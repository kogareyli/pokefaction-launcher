/**
 * 11/12 (Eddy : « tout préparer à l’avance pour que le clic sur Jouer lance le jeu tout de suite ») : dès l’ouverture du
 * launcher, EN FOND et sans bloquer l’écran, on fait ce que la bibliothèque de lancement (minecraft-java-core) faisait seulement
 * après le clic sur Jouer : lire les listes de fichiers (Mojang, modpack), vérifier les fichiers déjà là (cache des empreintes),
 * télécharger ce qui manque ou a changé (mods, Java, ressources de Minecraft), installer Fabric. Ensuite, toutes les 10 minutes,
 * si le modpack a changé en ligne (manifest.json), on recommence.
 *
 * Au clic sur Jouer, la bibliothèque refait sa vérification complète comme avant (rien n’est sauté : fichiers en trop retirés,
 * empreintes comparées), mais tout est déjà là : plus de téléchargement, disque « chaud », listes de Mojang déjà lues.
 *
 * Sécurité :
 *  - chaque fichier est téléchargé à part (dossier telechargements-en-cours), son SHA-1 vérifié, puis mis en place d’un coup
 *    (renommage) : jamais de fichier à moitié écrit, même si le launcher est fermé pendant le téléchargement ;
 *  - rien n’est effacé ici (le ménage des fichiers en trop reste fait au clic, par la bibliothèque) ;
 *  - jamais pendant une partie ou un lancement ; le clic sur Jouer attend la fin (avec la progression), et arrête la
 *    préparation si elle ne bouge plus depuis 30 s (puis la bibliothèque fait le travail elle-même, comme avant).
 */
import { accelererVerification, hacher } from './empreintes-cache.js';
import { fabricSansAttente } from './fabric-cache.js';
import { creerArchiveBase } from './cds-java.js';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let enCours = null;            // { promesse, arreter(), progression: { fait, total }, derniereActivite }
let derniere = null;           // { cle: instance + empreinte du manifest, fin: Date.now(), ok }
let infoVersion = null;        // { version, quand, valeur } : réponse de Mojang gardée pour le clic (moins de 30 min)
let javaPrepare = null;        // javaw.exe du jeu (Java du launcher), connu après la préparation
const ecouteurs = new Set();

function bibliotheque(relatif) {
    const m = require(path.join(path.dirname(require.resolve('minecraft-java-core')), relatif));
    return m.default || m;
}

function journalPreparation(dossier) {
    const fichier = path.join(dossier, 'preparation-launcher.txt');
    try { fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(fichier, ''); } catch { }
    return texte => { try { fs.appendFileSync(fichier, `[${new Date().toTimeString().slice(0, 8)}] ${texte}\n`); } catch { } };
}

function signaler(etat) { for (const f of ecouteurs) { try { f(etat); } catch { } } }

/** Écoute la progression de la préparation ({ fait, total } en octets, ou { texte }). Rend la fonction qui arrête l’écoute. */
export function surPreparation(f) { ecouteurs.add(f); return () => ecouteurs.delete(f); }

/** javaw.exe du Java du launcher vérifié par la dernière préparation (null si inconnu ou Java choisi par le joueur). */
export function javaDuJeu() { return javaPrepare; }

/** Une préparation tourne-t-elle ? */
export function preparationEnCours() { return !!enCours; }

/**
 * Au clic sur Jouer : attend la fin de la préparation en cours (s’il y en a une). Si elle n’avance plus depuis 30 s, on l’arrête
 * proprement et on rend la main : la bibliothèque fera elle-même ce qui reste, comme avant.
 */
export async function attendrePreparation() {
    if (!enCours) return;
    const p = enCours;
    await Promise.race([
        p.promesse.catch(() => { }),
        new Promise(r => {
            const veille = setInterval(() => {
                if (enCours !== p) { clearInterval(veille); r(); return; }
                if (Date.now() - p.derniereActivite > 30000) { clearInterval(veille); p.arreter('plus rien depuis 30 s'); r(); }
            }, 1000);
            p.promesse.finally(() => { clearInterval(veille); r(); });
        })
    ]);
    // l’arrêt prend effet en moins d’une seconde (téléchargements coupés, fichiers temporaires effacés)
    await Promise.race([p.promesse.catch(() => { }), new Promise(r => setTimeout(r, 5000))]);
}

/**
 * Réponse de Mojang (version de Minecraft) lue par la préparation il y a moins de 30 minutes : la bibliothèque la reprend au
 * clic sur Jouer au lieu de la redemander (une connexion de moins). Copie à chaque fois : la bibliothèque la modifie.
 */
function brancherInfoVersion() {
    let Json;
    try { Json = bibliotheque('Minecraft/Minecraft-Json.js'); } catch { return null; }
    if (!Json?.prototype?.GetInfoVersion) return null;
    const origine = Json.prototype.__pfOrigine || Json.prototype.GetInfoVersion;
    Json.prototype.__pfOrigine = origine;
    Json.prototype.GetInfoVersion = async function () {
        const v = String(this.options?.version);
        if (infoVersion && infoVersion.version === v && Date.now() - infoVersion.quand < 30 * 60000 && !/^(latest_|r$|lr$|s$|ls$)/.test(v)) {
            return JSON.parse(JSON.stringify(infoVersion.valeur));
        }
        const res = await origine.call(this);
        if (res && !res.error && res.json) infoVersion = { version: v, quand: Date.now(), valeur: JSON.parse(JSON.stringify(res)) };
        return res;
    };
    return Json;
}

/** Télécharge un fichier à part, vérifie son SHA-1, puis le met en place. Rend le nombre d’octets reçus. */
async function telechargerUn(f, temporaire, arret, surOctets) {
    fs.mkdirSync(path.dirname(temporaire), { recursive: true });
    const controle = new AbortController();
    const couper = () => controle.abort();
    arret.add(couper);
    let inactif = setTimeout(couper, 30000);
    const sortie = fs.createWriteStream(temporaire);
    const h = crypto.createHash('sha1');
    let recu = 0;
    try {
        const res = await fetch(f.url, { signal: controle.signal, cache: 'no-store' });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const lecteur = res.body.getReader();
        for (;;) {
            const { done, value } = await lecteur.read();
            if (done) break;
            clearTimeout(inactif); inactif = setTimeout(couper, 30000);
            const morceau = Buffer.from(value);
            h.update(morceau);
            recu += morceau.length;
            surOctets(morceau.length);
            if (!sortie.write(morceau)) await new Promise(r => sortie.once('drain', r));
        }
        await new Promise((r, j) => sortie.end(e => e ? j(e) : r()));
        const empreinte = h.digest('hex');
        if (f.sha1 && empreinte !== f.sha1) throw new Error(`empreinte différente (${path.basename(f.path)})`);
        fs.mkdirSync(path.dirname(f.path), { recursive: true });
        fs.renameSync(temporaire, f.path);
        return empreinte;
    } catch (e) {
        sortie.destroy();
        try { fs.unlinkSync(temporaire); } catch { }
        throw e;
    } finally {
        clearTimeout(inactif);
        arret.delete(couper);
    }
}

/**
 * Lance la préparation du jeu en fond (une seule à la fois). Ne fait rien si le même modpack a déjà été préparé il y a moins
 * de 6 h, sauf « forcer ». Rend une promesse (jamais en erreur : tout est noté dans preparation-launcher.txt).
 * @param {object} p
 * @param {string} p.chemin        dossier du jeu (%APPDATA%\.pokefaction)
 * @param {object} p.instance      pack (web/instances) : name, url, loader, ignored
 * @param {object} p.configClient  réglages du launcher (java_config, launcher_config)
 * @param {boolean} [p.forcer]
 */
export function preparerJeu({ chemin, instance, configClient, forcer = false }) {
    if (enCours) return enCours.promesse;
    if (!chemin || !instance?.url || !instance?.loader) return Promise.resolve(false);
    const arret = new Set();
    let arrete = null;
    const etat = {
        derniereActivite: Date.now(),
        arreter(raison) { if (!arrete) { arrete = raison || 'arrêt'; for (const c of arret) { try { c(); } catch { } } } },
    };
    const journal = journalPreparation(chemin);
    const bouge = () => { etat.derniereActivite = Date.now(); };
    // arrêtée (clic sur Jouer après 30 s sans progrès) : on ne va pas plus loin, même si une réponse arrive en retard
    const suite = valeur => { if (arrete) throw new Error(arrete); bouge(); return valeur; };
    let erreursTotal = 0;
    etat.promesse = (async () => {
        const debut = Date.now();
        try {
            const opts = {
                path: path.resolve(chemin).replace(/\\/g, '/'),
                instance: instance.name,
                url: instance.url,
                version: instance.loader.minecraft_version,
                timeout: 30000,
                downloadFileMultiple: Math.max(1, Math.min(10, Number(configClient?.launcher_config?.download_multi) || 5)),
                intelEnabledMac: configClient?.launcher_config?.intelEnabledMac,
                loader: {
                    path: `./loader/${String(instance.loader.loader_type).toLowerCase()}`,
                    type: String(instance.loader.loader_type).toLowerCase(),
                    build: String(instance.loader.loader_version).toLowerCase(),
                    enable: instance.loader.loader_type != 'none',
                },
                java: { path: configClient?.java_config?.java_path || null, version: null, type: 'jre' },
                ignored: Array.isArray(instance.ignored) ? [...instance.ignored] : [],
                mcp: null, verify: false,
            };
            const Libraries = bibliotheque('Minecraft/Minecraft-Libraries.js');
            const Assets = bibliotheque('Minecraft/Minecraft-Assets.js');
            const Logging = bibliotheque('Minecraft/Minecraft-Logging.js');
            const Java = bibliotheque('Minecraft/Minecraft-Java.js');
            const Loader = bibliotheque('Minecraft/Minecraft-Loader.js');
            const Json = brancherInfoVersion() || bibliotheque('Minecraft/Minecraft-Json.js');

            // 1. Le modpack en ligne : déjà préparé tel quel ? (vérification toutes les 10 minutes : une seule requête)
            const reponse = suite(await fetch(opts.url, { cache: 'no-store' }));
            if (!reponse.ok) throw new Error('liste du modpack : HTTP ' + reponse.status);
            const texte = await reponse.text();
            const cle = instance.name + '@' + crypto.createHash('sha1').update(texte).digest('hex');
            if (!forcer && derniere?.ok && derniere.cle === cle && Date.now() - derniere.fin < 6 * 3600000) {
                return derniere;
            }
            journal(`Préparation de ${instance.name} (modpack ${cle.slice(-8)})`);
            bouge();

            // 2. Listes de fichiers, comme la bibliothèque au clic sur Jouer (Mojang, modpack, Java)
            const info = suite(await new Json(opts).GetInfoVersion());
            if (!info || info.error || !info.json) throw new Error('Mojang : ' + (info?.message || 'version introuvable'));
            const { json, version } = info;
            const libs = suite(await new Libraries(opts).Getlibraries(json));
            const autres = [];
            for (const a of JSON.parse(texte)) {
                if (!a?.path) continue;
                autres.push({ sha1: a.hash, size: a.size, type: a.path.split('/')[0], path: `instances/${instance.name}/${a.path}`, url: a.url });
            }
            const ressources = suite(await new Assets(opts).getAssets(json));
            suite(await new Logging(opts).getLogging(json));
            const java = suite(opts.java.path ? { files: [] } : await new Java(opts).getJavaFiles(json));
            if (java.error) throw new Error('Java : ' + (java.message || java.error));
            bouge();

            // 3. Vérification sans bloquer l’écran (même règle que la bibliothèque : fichier absent, ou empreinte différente
            //    et pas dans la liste « ignored » du pack)
            const cache = accelererVerification(chemin);
            const empreinte = typeof cache.empreinte === 'function' ? cache.empreinte : hacher;
            const prefixeInstance = `${opts.path}/instances/${instance.name}/`;
            const aFaire = [];
            const liste = [...libs, ...autres, ...ressources, ...java.files].filter(f => f && f.path && f.type !== 'CFILE');
            let i = 0;
            const verifier = async () => {
                while (i < liste.length && !arrete) {
                    const f = liste[i++];
                    const complet = path.resolve(opts.path, f.path).replace(/\\/g, '/');
                    if (i % 500 === 0) bouge();
                    const ignore = complet.startsWith(prefixeInstance) && opts.ignored.includes(complet.slice(prefixeInstance.length));
                    if (ignore || !f.sha1) {
                        // fichier laissé au joueur (réglages…) ou sans empreinte : seulement s’il manque
                        if (!(await fs.promises.access(complet).then(() => true, () => false))) aFaire.push({ ...f, path: complet });
                        continue;
                    }
                    const h = await empreinte(complet);
                    if (h === null || h !== f.sha1) aFaire.push({ ...f, path: complet });
                }
            };
            await Promise.all(Array.from({ length: 8 }, verifier));
            if (arrete) throw new Error(arrete);
            journal(`${liste.length} fichiers vérifiés en ${((Date.now() - debut) / 1000).toFixed(1)} s ; ${aFaire.length} à télécharger`);

            // 4. Téléchargements (à part, vérifiés, puis mis en place)
            if (aFaire.length) {
                const temporaires = path.join(chemin, 'telechargements-en-cours');
                try { fs.rmSync(temporaires, { recursive: true, force: true }); } catch { }
                const total = aFaire.reduce((s, f) => s + (Number(f.size) || 0), 0);
                let fait = 0, erreurs = 0, n = 0, k = 0;
                signaler({ fait, total });
                const suivant = async () => {
                    while (k < aFaire.length && !arrete) {
                        const f = aFaire[k++];
                        try {
                            const h = await telechargerUn(f, path.join(temporaires, String(n++)), arret, o => { fait += o; bouge(); signaler({ fait, total }); });
                            cache.noter?.(f.path, h);
                        } catch (e) {
                            erreurs++; erreursTotal++;
                            if (!arrete) journal(`téléchargement raté : ${f.path.replace(opts.path + '/', '')} (${e?.message || e})`);
                        }
                    }
                };
                await Promise.all(Array.from({ length: Math.min(opts.downloadFileMultiple, aFaire.length) }, suivant));
                try { fs.rmSync(temporaires, { recursive: true, force: true }); } catch { }
                if (arrete) throw new Error(arrete);
                journal(`${(fait / 1048576).toFixed(1)} Mo téléchargés, ${erreurs} erreur(s)`);
            }
            try { cache(); } catch { }

            // 4 bis. Archive CDS de base de ce Java (une fois par version de Java, 1 s ; voir cds-java.js). Jamais dans un Java
            //        choisi par le joueur (java_path) : seulement celui du launcher.
            if (!opts.java.path && java.path) {
                javaPrepare = java.path;
                if (suite(await creerArchiveBase(java.path))) journal('Java : archive CDS de base prête');
            }

            // 5. Fabric (fiche gardée sur le PC, bibliothèques manquantes)
            if (opts.loader.enable && !arrete) {
                fabricSansAttente(chemin, journal);
                const l = new Loader(opts);
                l.on('progress', bouge); l.on('check', bouge);
                await l.GetLoader(version, opts.java.path || java.path);
            }
            suite();
            const ok = erreursTotal === 0; // un téléchargement raté : on réessaiera à la prochaine vérification (10 min)
            derniere = { cle, fin: Date.now(), ok };
            journal(`Prêt en ${((Date.now() - debut) / 1000).toFixed(1)} s`);
            return derniere;
        } catch (e) {
            journal('Préparation interrompue : ' + (e?.message || e));
            return false;
        } finally {
            signaler({ fin: true });
        }
    })().finally(() => { if (enCours === etat) enCours = null; });
    enCours = etat;
    return etat.promesse;
}
