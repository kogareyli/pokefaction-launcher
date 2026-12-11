/**
 * Anti-triche PokéFaction, côté launcher (4.2) : au clic sur Jouer, analyse visible du dossier du jeu.
 *  - Packs de ressources x-ray (nom, ou pierre/deepslate… remplacées par un modèle vide) : déplacés dans
 *    « resourcepacks-retires » (le joueur les retrouve, mais ils ne sont plus dans le jeu).
 *  - Luminosité trafiquée dans options.txt (gamma au-dessus de 100 % = « fullbright ») : remise à 100 %.
 * Les mods en trop sont déjà effacés par la vérification des fichiers du launcher, et le jeu lui-même est surveillé
 * pendant toute la partie par le mod PokéFaction (rapport au serveur toutes les 2 minutes).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BLOCS = ['stone', 'deepslate', 'netherrack', 'tuff', 'andesite', 'diorite', 'granite', 'dirt'];
const NOMS = /x[\s_-]?ray|ore[\s_-]?finder|xray/i;

// --- lecture .zip minimale (comme tools/lib/zip.js, sans dépendance)
// 11/12 (optimisation du lancement) : le pack n’est plus lu en entier (31 packs = 251 Mo relus à chaque Jouer, plusieurs
// secondes sur un disque dur) : seulement la fin du fichier (le sommaire du zip) puis les quelques modèles de blocs regardés.
function lirePlage(fd, debut, longueur) {
    const b = Buffer.alloc(Math.max(0, longueur));
    let lu = 0;
    while (lu < b.length) {
        const n = fs.readSync(fd, b, lu, b.length - lu, debut + lu);
        if (!n) break;
        lu += n;
    }
    return lu === b.length ? b : b.subarray(0, lu);
}
function entreesZip(fd, taille) {
    const queue = Math.min(taille, 22 + 0xffff);
    if (queue < 22) return [];
    const fin = lirePlage(fd, taille - queue, queue);
    let i = -1;
    for (let k = fin.length - 22; k >= 0; k--) if (fin.readUInt32LE(k) === 0x06054b50) { i = k; break; }
    if (i < 0) return [];
    const nb = fin.readUInt16LE(i + 10), tailleSommaire = fin.readUInt32LE(i + 12), debutSommaire = fin.readUInt32LE(i + 16);
    if (debutSommaire + tailleSommaire > taille) return [];
    const buf = lirePlage(fd, debutSommaire, tailleSommaire);
    let pos = 0;
    const entrees = [];
    for (let j = 0; j < nb && pos + 46 <= buf.length && buf.readUInt32LE(pos) === 0x02014b50; j++) {
        const lgNom = buf.readUInt16LE(pos + 28);
        entrees.push({
            // certains outils (PowerShell 5) écrivent les chemins avec « \ »
            nom: buf.toString('utf8', pos + 46, pos + 46 + lgNom).replace(/\\/g, '/'), methode: buf.readUInt16LE(pos + 10),
            taille: buf.readUInt32LE(pos + 20), offset: buf.readUInt32LE(pos + 42),
        });
        pos += 46 + lgNom + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
    }
    return entrees;
}
function lireZip(fd, e) {
    const entete = lirePlage(fd, e.offset, 30);
    if (entete.length < 30) return Buffer.alloc(0);
    const d = lirePlage(fd, e.offset + 30 + entete.readUInt16LE(26) + entete.readUInt16LE(28), e.taille);
    return e.methode === 8 ? zlib.inflateRawSync(d) : Buffer.from(d);
}

/** Un modèle ou un état de bloc qui rend le bloc invisible ? */
function modeleVide(texte) {
    let m;
    try { m = JSON.parse(texte); } catch { return false; }
    const t = JSON.stringify(m).toLowerCase();
    if (m.elements && Array.isArray(m.elements) && m.elements.length === 0) return true;
    if (!m.parent && !m.elements && !m.variants && !m.multipart) return true;
    return /"(minecraft:)?block\/air"|xray|invisible/.test(t);
}

/** Raison pour laquelle ce pack est un x-ray, ou null. */
function packXray(chemin, nom) {
    if (NOMS.test(nom)) return 'nom du pack';
    const fichiers = [];
    for (const b of BLOCS) fichiers.push(`assets/minecraft/models/block/${b}.json`, `assets/minecraft/blockstates/${b}.json`);
    try {
        if (fs.statSync(chemin).isDirectory()) {
            for (const f of fichiers) {
                const p = path.join(chemin, f);
                if (fs.existsSync(p) && modeleVide(fs.readFileSync(p, 'utf8'))) return 'bloc invisible (' + path.basename(f) + ')';
            }
        } else if (/\.zip$/i.test(nom)) {
            const fd = fs.openSync(chemin, 'r');
            try {
                for (const e of entreesZip(fd, fs.fstatSync(fd).size)) {
                    if (fichiers.includes(e.nom) && modeleVide(lireZip(fd, e).toString('utf8'))) return 'bloc invisible (' + path.basename(e.nom) + ')';
                }
            } finally { fs.closeSync(fd); }
        }
    } catch { /* pack illisible : ignoré */ }
    return null;
}

// Mods et clients de triche connus (nom du fichier .jar, ou dossier laissé par le client dans le jeu)
const TRICHE = /meteor|wurst|aristois|liquidbounce|baritone|xray|x-ray|freecam|bleachhack|thunderhack|boze|coffee|rusherhack|kamiblue|impact|inertia|killaura|autoclicker|seedcracker|sigma|lambda/i;
const DOSSIERS_TRICHE = ['meteor-client', 'wurst', 'baritone', 'LiquidBounce', 'liquidbounce', 'aristois', 'thunderhack', 'bleachhack', 'boze', 'rusherhack'];

const pause = ms => new Promise(r => setTimeout(r, ms));

/**
 * Analyse le dossier du jeu, étape par étape. etape({ texte, pct, fait, corrige }) affiche l'avancement (fenêtre
 * « PokéFaction Anti-Cheat » et barre du launcher). Renvoie ce qui a été corrigé, vide si tout va bien.
 */
export async function analyserJeu(dossierInstance, etape) {
    const debut = Date.now();
    const corrige = [];
    // 30/11 (Eddy : « ne donne aucune info de ce qu'on regarde ») : un seul message neutre, jamais le détail des vérifications
    const signaler = (texte, pct) => { try { etape({ texte: pct === 100 ? 'Analyse terminée' : 'Analyse du jeu…', pct, fin: pct === 100 }); } catch { } };
    const quarantaine = nom => { const d = path.join(dossierInstance, nom); fs.mkdirSync(d, { recursive: true }); return d; };

    // 1. Mods : un .jar de triche est retiré (le launcher efface ensuite tout ce qui n'est pas dans le modpack)
    signaler('Vérification des mods…', 8);
    const mods = path.join(dossierInstance, 'mods');
    const jars = fs.existsSync(mods) ? fs.readdirSync(mods).filter(f => /\.jar$/i.test(f)) : [];
    for (const nom of jars) {
        if (!TRICHE.test(nom) || /^pokefaction/i.test(nom)) continue;
        try {
            fs.renameSync(path.join(mods, nom), path.join(quarantaine('mods-retires'), nom));
            corrige.push(`Mod de triche retiré : « ${nom} »`);
        } catch { corrige.push(`Mod de triche trouvé : « ${nom} »`); }
    }
    await pause(40);
    signaler('Vérification des mods…', 25, 'Mods vérifiés');

    // 2. Clients de triche : dossiers qu'ils laissent dans le jeu (signalé seulement : le jeu est surveillé ensuite)
    signaler('Recherche de clients de triche…', 35);
    const traces = DOSSIERS_TRICHE.filter(d => fs.existsSync(path.join(dossierInstance, d)));
    await pause(40);
    signaler('Recherche de clients de triche…', 48, traces.length ? `Traces de ${traces.join(', ')} (surveillé pendant la partie)` : 'Aucun client de triche', traces.length > 0);

    // 3. Packs de ressources x-ray : déplacés dans « resourcepacks-retires »
    const packs = path.join(dossierInstance, 'resourcepacks');
    const liste = fs.existsSync(packs) ? fs.readdirSync(packs) : [];
    let n = 0;
    for (const nom of liste) {
        signaler(`Analyse des packs de ressources… (${++n}/${liste.length})`, 48 + Math.round(32 * n / Math.max(1, liste.length)));
        const raison = packXray(path.join(packs, nom), nom);
        if (raison) {
            try {
                fs.renameSync(path.join(packs, nom), path.join(quarantaine('resourcepacks-retires'), nom));
                corrige.push(`Pack x-ray retiré : « ${nom} » (${raison}), mis dans resourcepacks-retires`);
            } catch { corrige.push(`Pack x-ray trouvé : « ${nom} » (impossible de le déplacer)`); }
        }
        await pause(0);
    }
    await pause(40);
    signaler('Analyse des packs de ressources…', 80, liste.length ? `${liste.length} pack${liste.length > 1 ? 's' : ''} analysé${liste.length > 1 ? 's' : ''}` : 'Aucun pack de ressources');

    // 4. Luminosité : la barre du jeu s'arrête à 100 % (gamma 1.0). Au-dessus = modifié à la main pour voir dans le noir.
    signaler('Vérification des réglages…', 88);
    const options = path.join(dossierInstance, 'options.txt');
    try {
        if (fs.existsSync(options)) {
            const t = fs.readFileSync(options, 'utf8');
            const m = t.match(/^gamma:(.*)$/m);
            if (m && parseFloat(m[1]) > 1.0001) {
                fs.writeFileSync(options, t.replace(/^gamma:.*$/m, 'gamma:1.0'));
                corrige.push(`Luminosité remise à 100 % (elle était à ${Math.round(parseFloat(m[1]) * 100)} %)`);
            }
        }
    } catch { /* options.txt occupé : on laisse, le serveur vérifiera */ }
    await pause(40);
    for (const c of corrige) signaler(null, null, c, true);
    signaler(corrige.length ? 'Problèmes corrigés, lancement du jeu…' : 'Aucune triche détectée · protection active', 100, corrige.length ? null : 'Réglages vérifiés');
    try { etape({ fin: true }); } catch { }
    // 3.5.1 (Eddy : « que le lancement soit plus rapide ») : l'analyse reste visible 0,8 s au lieu de 2,5 s, et sans pauses entre les étapes
    const reste = 800 - (Date.now() - debut);
    if (reste > 0) await pause(reste);
    return corrige;
}
