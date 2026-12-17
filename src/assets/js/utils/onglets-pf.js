/**
 * Onglets PokéFaction des paramètres :
 *  - Mon profil : les stats envoyées par le serveur Minecraft (API des comptes, pf_mon_profil).
 *  - Graphismes : PC faible / équilibré / beau, appliqué au lancement du jeu (options.txt + shaders Iris).
 *  - Signaler un bug : texte + journal du jeu, envoyé au PokéFaction Panel d'Eddy (pf_signaler).
 */
import { PokeFactionAPI } from './pokefaction-api.js';
import { spritePf } from './sprites-pf.js';
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';

function echapper(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function nombre(n) {
    return Number(n || 0).toLocaleString('fr-FR');
}

function ilYA(ms) {
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 2) return 'à l\'instant';
    if (min < 60) return `il y a ${min} min`;
    if (min < 48 * 60) return `il y a ${Math.round(min / 60)} h`;
    return `il y a ${Math.round(min / 1440)} jours`;
}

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
    equilibre: {
        options: { renderDistance: '12', simulationDistance: '8', graphicsMode: '1', particles: '1', entityDistanceScaling: '1.0',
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
 * 6.4 (Eddy : « mets les réglages auto pour que les joueurs aient les trucs beaux ») : mode « auto » = le launcher regarde la
 * carte graphique (nom donné par WebGL) et la mémoire : bonne carte → « beau » (shaders), moyenne → « équilibré », sinon « faible ».
 */
export function modeAuto() {
    let carte = '';
    try {
        const gl = document.createElement('canvas').getContext('webgl');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        carte = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '').toLowerCase();
    } catch { /* pas de WebGL */ }
    const memoire = require('os').totalmem() / 1024 ** 3;
    let mode = 'faible';
    if (/rtx|gtx ?(10[6-8]0|16[5-6]0|titan)|rx ?([5-7]\d{3})|radeon pro|arc ?a[57]/.test(carte)) mode = 'beau';
    else if (/geforce|gtx|quadro|radeon rx|rx ?\d{3}|radeon r9|iris(\(r\))? xe|arc|radeon\(tm\) graphics|radeon graphics|780m|680m/.test(carte)) mode = 'equilibre';
    if (memoire < 8 && mode === 'beau') mode = 'equilibre';
    if (memoire < 6) mode = 'faible';
    console.log('[graphismes] auto :', carte || '(inconnue)', Math.round(memoire) + ' Go', '→', mode);
    return mode;
}

/**
 * Applique le mode choisi dans le dossier de l'instance, juste avant de lancer le jeu.
 * Rend true quand c'est fait (ou rien à faire : « perso »), false si le jeu n'a pas encore d'options.txt (à refaire au prochain Jouer).
 * 5/12 : appelé une seule fois par choix (voir home.js, configClient.graphismes_faits).
 */
export function appliquerGraphismes(dossierInstance, mode) {
    if (!mode || mode === 'auto') mode = modeAuto();
    const m = MODES_GRAPHIQUES[mode];
    if (!m) return true; // « perso » : on ne touche à rien
    // options.txt : on remplace seulement nos clés, le reste (touches, son…) ne bouge pas
    let fichier = `${dossierInstance}/options.txt`;
    // Premier lancement (pas d'options.txt) : on n'en crée pas, sinon Default Options ne poserait pas les touches du modpack.
    // 11/12 (optimisation, PC faibles) : on règle à la place les options PAR DÉFAUT du modpack (config/defaultoptions/options.txt,
    // déjà téléchargées par la préparation en fond), que Default Options recopie au premier démarrage : un PC faible a ses
    // réglages légers dès la toute première partie (avant : seulement à partir du 2e lancement).
    if (!fs.existsSync(fichier)) {
        const defaut = `${dossierInstance}/config/defaultoptions/options.txt`;
        if (!fs.existsSync(defaut)) return false;
        fichier = defaut;
    }
    let lignes = fs.readFileSync(fichier, 'utf8').split(/\r?\n/).filter(l => l.length);
    const vus = new Set();
    lignes = lignes.map(l => {
        const k = l.slice(0, l.indexOf(':'));
        if (k in m.options) { vus.add(k); return `${k}:${m.options[k]}`; }
        return l;
    });
    for (const [k, v] of Object.entries(m.options)) if (!vus.has(k)) lignes.push(`${k}:${v}`);
    fs.mkdirSync(dossierInstance, { recursive: true });
    fs.writeFileSync(fichier, lignes.join('\n') + '\n');
    // Shaders (Iris) : on allume ou on éteint, le pack choisi reste le même
    const iris = `${dossierInstance}/config/iris.properties`;
    try {
        let t = fs.existsSync(iris) ? fs.readFileSync(iris, 'utf8') : '';
        if (/^enableShaders=/m.test(t)) t = t.replace(/^enableShaders=.*$/m, `enableShaders=${m.shaders}`);
        else t += `\nenableShaders=${m.shaders}\n`;
        // 6.4.1 (Eddy : « mets le shader Complementary ») : en mode Beau, toujours Complementary Unbound
        if (m.shaders) {
            const packs = fs.existsSync(`${dossierInstance}/shaderpacks`) ? fs.readdirSync(`${dossierInstance}/shaderpacks`) : [];
            const pack = packs.find(p => /complementary/i.test(p)) || (!/^shaderPack=.+$/m.test(t) && packs.find(p => !p.endsWith('.txt')));
            if (pack) t = /^shaderPack=/m.test(t) ? t.replace(/^shaderPack=.*$/m, `shaderPack=${pack}`) : t + `shaderPack=${pack}\n`;
        }
        fs.mkdirSync(`${dossierInstance}/config`, { recursive: true });
        fs.writeFileSync(iris, t);
    } catch (err) { console.error('iris.properties', err); }
    return true;
}

// ---------------------------------------------------------------- Narrateur
/**
 * v53 (6/12, Eddy : « au tout début du jeu, le narrateur de Minecraft se met à parler, il faut le supprimer ») : à CHAQUE Jouer,
 * narrateur coupé, raccourci Ctrl+B coupé, pas d'écran d'accessibilité au premier lancement (c'est lui qui fait parler le
 * narrateur tout seul). On remplace seulement ces 3 clés de options.txt ; pas de fichier (premier lancement) : on n'en crée pas
 * (Default Options pose config/defaultoptions/options.txt, qui a déjà ces 3 valeurs, et le mod PokéFaction les remet aussi).
 */
export const OPTIONS_NARRATEUR = { narrator: '0', narratorHotkey: 'false', onboardAccessibility: 'false' };

export function appliquerNarrateurCoupe(dossierInstance) {
    const fichier = `${dossierInstance}/options.txt`;
    if (!fs.existsSync(fichier)) return false;
    let lignes = fs.readFileSync(fichier, 'utf8').split(/\r?\n/).filter(l => l.length);
    const vus = new Set();
    let change = false;
    lignes = lignes.map(l => {
        const k = l.slice(0, l.indexOf(':'));
        if (k in OPTIONS_NARRATEUR) {
            vus.add(k);
            const voulu = `${k}:${OPTIONS_NARRATEUR[k]}`;
            if (l !== voulu) change = true;
            return voulu;
        }
        return l;
    });
    for (const [k, v] of Object.entries(OPTIONS_NARRATEUR)) if (!vus.has(k)) { lignes.push(`${k}:${v}`); change = true; }
    if (change) fs.writeFileSync(fichier, lignes.join('\n') + '\n');
    return change;
}

// ---------------------------------------------------------------- Écran de chargement du jeu
/**
 * Écran de chargement de Minecraft (mod Custom Splash Screen) aux couleurs PokéFaction :
 * logo Rayquaza sur fond sombre au lieu du logo Mojang sur fond rouge. Refait à chaque Jouer
 * (le dossier config n'est installé qu'une fois par le launcher, les anciens joueurs l'ont aussi).
 */
/**
 * 3.5.1 (Eddy : « le lancement du jeu, que ce soit plus rapide ») : ModernFix ne charge les modèles des blocs et des objets
 * que lorsqu'ils servent. Le jeu démarre plus vite et prend moins de mémoire. Pour revenir en arrière : mettre
 * « mixin.perf.dynamic_resources=false » dans config/modernfix-mixins.properties (le launcher ne touche pas à un « false » écrit à la main).
 */
export async function appliquerDemarrageRapide(dossierInstance) {
    const fichier = path.join(dossierInstance, 'config', 'modernfix-mixins.properties')
    let texte = ''
    try { texte = fs.readFileSync(fichier, 'utf8') } catch { /* pas encore de fichier : ModernFix le complétera */ }
    if (/^\s*mixin\.perf\.dynamic_resources\s*=/m.test(texte)) return false // déjà réglé (par nous ou par le joueur)
    fs.mkdirSync(path.dirname(fichier), { recursive: true })
    fs.writeFileSync(fichier, texte + (texte && !texte.endsWith('\n') ? '\n' : '') + 'mixin.perf.dynamic_resources=true\n')
    return true
}

/** Télécharge la photo qui suit celle du dernier lancement (liste web/chargement.json) dans « dest » ; true si c’est fait. */
async function telechargerFond(dossier, dest, destTour) {
    const nodeFetch = require('node-fetch');
    const liste = await (await nodeFetch(`${pkg.url}/chargement.json?t=${Date.now()}`, { timeout: 4000 })).json();
    const fonds = (Array.isArray(liste) ? liste : []).filter(u => typeof u === 'string' && u.startsWith('https://'));
    if (!fonds.length) return false;
    const tourFichier = `${dossier}/customsplashscreen/pokefaction-tour.txt`;
    let tour = parseInt(fs.existsSync(tourFichier) ? fs.readFileSync(tourFichier, 'utf8') : '', 10);
    tour = ((Number.isFinite(tour) ? tour : Math.floor(Math.random() * fonds.length) - 1) + 1) % fonds.length;
    const r = await nodeFetch(encodeURI(fonds[tour]), { timeout: 8000 });
    if (!r.ok) throw new Error('fond ' + r.status);
    const octets = await r.buffer();
    if (octets.length < 1000 || octets[0] !== 0x89 || octets[1] !== 0x50) throw new Error('le fond n’est pas un PNG');
    fs.mkdirSync(`${dossier}/customsplashscreen`, { recursive: true });
    // écrit à côté puis renomme : jamais une image coupée en deux
    fs.writeFileSync(dest + '.pf-temp', octets);
    fs.renameSync(dest + '.pf-temp', dest);
    fs.writeFileSync(destTour, String(tour));
    return true;
}

let fondEnPreparation = null;
/**
 * 11/12 : prépare la photo du PROCHAIN lancement (background-suivant.png), en fond. Rien à faire si elle est déjà prête,
 * ou si le jeu n’a pas encore de dossier config (premier lancement).
 */
export function preparerFondSuivant(dossierInstance) {
    const dossier = `${dossierInstance}/config`;
    const suivant = `${dossier}/customsplashscreen/background-suivant.png`, tourSuivant = `${dossier}/customsplashscreen/pokefaction-tour-suivant.txt`;
    if (!fs.existsSync(dossier) || (fs.existsSync(suivant) && fs.existsSync(tourSuivant))) return Promise.resolve(false);
    if (!fondEnPreparation) fondEnPreparation = telechargerFond(dossier, suivant, tourSuivant).finally(() => { fondEnPreparation = null; });
    return fondEnPreparation;
}

export async function appliquerEcranChargement(dossierInstance) {
    const dossier = `${dossierInstance}/config`;
    if (!fs.existsSync(dossier)) return; // premier lancement : le modpack pose d'abord ses réglages
    // fichier du launcher (à côté de launcher.html, aussi dans app.asar) : fs le lit, fetch refuse file://
    const image = fs.readFileSync(require('url').fileURLToPath(new URL('assets/images/logo/ecran-chargement.png', location.href)));
    fs.mkdirSync(`${dossier}/customsplashscreen`, { recursive: true });
    const logo = `${dossier}/customsplashscreen/square_logo.png`;
    if (!fs.existsSync(logo) || !fs.readFileSync(logo).equals(image)) fs.writeFileSync(logo, image);
    // 1/12 (Eddy : « mets toutes ces images en diapo sur le launcher et sur le chargement du jeu » ; « laisse le logo que en haut
    // et en plus gros ») : le fond est une photo du serveur avec le logo en grand EN HAUT, déjà dessiné dedans
    // (web/images/chargement, liste dans web/chargement.json) ; une photo différente à chaque lancement ; plus de logo au milieu.
    // Sans internet : le dernier fond posé ; jamais posé : l'ancien écran (logo au milieu sur fond sombre).
    const fond = `${dossier}/customsplashscreen/background.png`, tourFichier = `${dossier}/customsplashscreen/pokefaction-tour.txt`;
    const suivant = `${dossier}/customsplashscreen/background-suivant.png`, tourSuivant = `${dossier}/customsplashscreen/pokefaction-tour-suivant.txt`;
    let avecFond = false;
    // 11/12 (optimisation du lancement) : la photo (1,2 à 1,7 Mo) n’est plus téléchargée APRÈS le clic sur Jouer (jusqu’à
    // plusieurs secondes d’attente avec une connexion lente) : la suivante est préparée à l’avance (ouverture du launcher,
    // ou pendant la partie précédente) dans background-suivant.png ; au clic, on la met en place sans rien télécharger.
    try {
        if (fs.existsSync(suivant) && fs.existsSync(tourSuivant)) {
            fs.renameSync(suivant, fond);
            fs.renameSync(tourSuivant, tourFichier);
        }
    } catch (err) { console.error('fond du chargement (suivant)', err); }
    if (fs.existsSync(fond) && fs.existsSync(tourFichier)) {
        avecFond = true;
        preparerFondSuivant(dossierInstance).catch(err => console.error('fond suivant', err)); // pour le prochain lancement, sans attendre
    } else {
        // jamais de fond posé (2e lancement d’une installation) : on le télécharge maintenant, comme avant
        try { avecFond = await telechargerFond(dossier, fond, tourFichier); } catch (err) { console.error('fond du chargement', err); }
    }
    const fichier = `${dossier}/customsplashscreen.json`;
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync(fichier, 'utf8')); } catch { /* absent ou abîmé : on le refait */ }
    Object.assign(cfg, {
        logoStyle: avecFond ? 'Hidden' : 'Aspect1to1',
        logoBlend: false,
        backgroundImage: avecFond,
        splashBackgroundColor: '#0A0A0B',
        splashProgressBarColor: '#b8944a',
        splashProgressFrameColor: '#383838',
        splashProgressBackgroundColor: '#0A0A0B',
    });
    fs.writeFileSync(fichier, JSON.stringify(cfg, null, 2));
}

// ---------------------------------------------------------------- Mon profil
/** Rendu de la carte « Mon profil » (r = réponse de pf_mon_profil, tete = background-image de la tête). */
export function rendreProfil(zone, r, tete) {
    const d = r.donnees || {};
    const total = Math.max(1, d.arenesTotal || 1);
    const cases = [
        ['Temps de jeu', `${String(d.heures ?? 0).replace('.', ',')} h`],
        ['Arènes', `${d.arenes ?? 0} / ${total}`],
        ['Argent', `${nombre(d.argent)} $`],
        ['Pokédex', `${nombre(d.especes)} espèces`],
        ['Captures', nombre(d.captures)],
        ['Shiny', nombre(d.shiny)],
        ['Limite de niveau', d.limite > 0 ? `niveau ${d.limite}` : '–'],
        ['Missions du jour', `${d.missions ?? 0} / 3`],
    ];
    const equipe = (d.equipe || []).map(p => `
        <div class="pf-pokemon${p.shiny ? ' pf-shiny' : ''}" title="${echapper(p.nom)}${p.shiny ? ' (shiny)' : ''}">
            ${spritePf(p.dex, p.espece) ? `<img class="pp-sprite-pf" src="${spritePf(p.dex, p.espece)}" alt="" loading="lazy">` : `<img src="${SPRITES}/${p.shiny ? 'shiny/' : ''}${Number(p.dex) || 0}.png" alt="" loading="lazy">`}
            <span class="pf-pokemon-nom">${echapper(p.nom)}</span>
            <span class="pf-pokemon-niv">niv. ${Number(p.niveau) || 0}</span>
        </div>`).join('');
    const couleurGrade = /^#[0-9A-F]{6}$/i.test(d.gradeCouleur || '') ? d.gradeCouleur : 'inherit';
    zone.innerHTML = `
        <div class="pf-carte-joueur">
            <div class="pf-tete"></div>
            <div>
                <div class="pf-pseudo">${echapper(r.pseudo)}</div>
                <div class="pf-sous">
                    ${d.grade ? `<span class="pf-grade" style="color:${couleurGrade}">${echapper(d.grade)}</span> · ` : ''}
                    ${d.faction ? `Faction <b>${echapper(d.faction)}</b>` : 'Sans faction'}
                </div>
                ${d.prochaineArene ? `<div class="pf-sous">Prochaine : ${echapper(d.prochaineArene)}</div>` : ''}
            </div>
        </div>
        <div class="pf-barre"><div style="width:${Math.min(100, Math.round(100 * (d.arenes || 0) / total))}%"></div></div>
        <div class="pf-grille">${cases.map(([t, v]) => `<div class="pf-case"><span>${t}</span><b>${echapper(v)}</b></div>`).join('')}</div>
        <div class="pf-titre-equipe">Mon équipe</div>
        <div class="pf-equipe">${equipe || '<div class="pf-vide">Aucun Pokémon dans l\'équipe.</div>'}</div>
        <div class="pf-maj">Mis à jour ${d.vuLe ? ilYA(d.vuLe) : ''} (toutes les 5 minutes pendant que tu joues)</div>`;
    if (tete) zone.querySelector('.pf-tete').style.backgroundImage = tete;
}

export default class OngletsPF {
    async init(db, config) {
        this.db = db;
        this.config = config;
        this.profil();
        this.graphismes();
        this.bug();
    }

    async compte() {
        const configClient = await this.db.readData('configClient');
        const compte = configClient?.account_selected != null ? await this.db.readData('accounts', configClient.account_selected) : null;
        return { configClient, compte };
    }

    api() {
        return new PokeFactionAPI(this.config.pokefaction_api);
    }

    profil() {
        const bouton = document.querySelector('.nav-settings-btn#profil');
        const zone = document.querySelector('.pf-profil');
        if (!bouton || !zone) return;
        bouton.addEventListener('click', () => this.chargerProfil(zone));
        document.querySelector('.pf-profil-rafraichir')?.addEventListener('click', () => this.chargerProfil(zone));
    }

    async chargerProfil(zone) {
        zone.innerHTML = '<div class="pf-vide">Chargement…</div>';
        try {
            const { compte } = await this.compte();
            if (!compte?.pokefaction?.session) throw new Error('Connecte-toi à un compte pour voir ton profil.');
            const r = await this.api().rpc('pf_mon_profil', { p_session: compte.pokefaction.session });
            if (r.aucun || !r.donnees) {
                zone.innerHTML = `<div class="pf-vide">Pas encore de profil pour <b>${echapper(r.pseudo || compte.name)}</b>.<br>Joue sur le serveur : ton profil apparaîtra ici quelques minutes après.</div>`;
                return;
            }
            rendreProfil(zone, r, document.querySelector('.player-head')?.style.backgroundImage || '');
        } catch (err) {
            zone.innerHTML = `<div class="pf-vide">${echapper(err.message || err)}</div>`;
        }
    }

    // ---------------------------------------------------------------- Graphismes
    async graphismes() {
        const boutons = document.querySelectorAll('.pf-mode');
        if (!boutons.length) return;
        const { configClient } = await this.compte();
        const actuel = configClient?.graphismes || 'auto';
        boutons.forEach(b => b.classList.toggle('active-close', b.dataset.mode === actuel));
        boutons.forEach(b => b.addEventListener('click', async () => {
            const cfg = await this.db.readData('configClient');
            cfg.graphismes = b.dataset.mode;
            cfg.graphismes_instant = Date.now(); // 5/12 : appliqué une fois, au prochain Jouer
            await this.db.updateData('configClient', cfg);
            boutons.forEach(x => x.classList.toggle('active-close', x === b));
        }));
    }

    // ---------------------------------------------------------------- Signaler un bug
    bug() {
        const envoyer = document.querySelector('.pf-bug-envoyer');
        if (!envoyer) return;
        const texte = document.querySelector('.pf-bug-texte');
        const journal = document.querySelector('.pf-bug-journal');
        const etat = document.querySelector('.pf-bug-etat');
        envoyer.addEventListener('click', async () => {
            const t = texte.value.trim();
            etat.className = 'pf-bug-etat';
            if (t.length < 5) { etat.textContent = 'Explique le problème en quelques mots.'; etat.classList.add('pf-erreur'); return; }
            envoyer.disabled = true;
            etat.textContent = 'Envoi…';
            try {
                const { compte, configClient } = await this.compte();
                if (!compte?.pokefaction?.session) throw new Error('Connecte-toi à un compte pour envoyer un signalement.');
                let log = null;
                if (journal.checked) {
                    try {
                        const { dossierJeu } = await import('../utils.js');
                        const chemin = await dossierJeu(this.config.dataDirectory);
                        const instance = configClient?.instance_select || 'PokeFaction';
                        const f = `${chemin}/instances/${instance}/logs/latest.log`;
                        if (fs.existsSync(f)) log = fs.readFileSync(f, 'utf8').slice(-100000);
                    } catch (err) { console.error('journal du jeu', err); }
                }
                await this.api().rpc('pf_signaler', { p_session: compte.pokefaction.session, p_texte: t, p_journal: log, p_version: pkg.version });
                texte.value = '';
                etat.textContent = 'Merci ! Ton signalement est bien arrivé chez le staff.';
                etat.classList.add('pf-ok');
            } catch (err) {
                etat.textContent = err.message || String(err);
                etat.classList.add('pf-erreur');
            } finally {
                envoyer.disabled = false;
            }
        });
    }
}
