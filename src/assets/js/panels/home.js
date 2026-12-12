/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */
import { config, database, logger, changePanel, appdata, dossierJeu, setStatus, pkg, popup, enMaintenance, texteMaintenance } from '../utils.js'

const { Launch } = require('minecraft-java-core')
import { PokeFactionAPI, ecrireTicket } from '../utils/pokefaction-api.js'
import { appliquerGraphismes, appliquerEcranChargement, appliquerDemarrageRapide, appliquerNarrateurCoupe } from '../utils/onglets-pf.js'
import { memoireJeu, argumentsJvm } from '../utils/memoire-jeu.js'
import { analyserJeu } from '../utils/anti-triche.js'
import { accelererVerification } from '../utils/empreintes-cache.js'
import { fabricSansAttente, journalLancement } from '../utils/fabric-cache.js'
import { diaporama } from '../utils/diaporama.js'
import { preparerCarte, etapeJeu, fichierJeu, infosDl, erreurJeu, resteEstime } from '../utils/progression-jeu.js' // 3.7.25 : carte de progression façon Minecraft
import { initRailTest } from '../utils/serveur-test.js'
import { fermeture, appliquerFermeture } from '../utils/fermeture.js'
import { restaurerReglagesJoueur, sauverReglagesJoueur } from '../utils/reglages-joueur.js'
import { preparerJeu, preparationEnCours, attendrePreparation, surPreparation, javaDuJeu } from '../utils/preparation-jeu.js'
import { argumentsCds } from '../utils/cds-java.js'
import { preparerFondSuivant } from '../utils/onglets-pf.js'
const { shell, ipcRenderer } = require('electron')
const fs = require('fs')

// Texte lisible pour n'importe quelle erreur renvoyée pendant l'installation ou le lancement du jeu
function messageErreur(err) {
    if (!err) return 'Erreur inconnue.'
    if (typeof err === 'string') return err
    if (typeof err.error === 'string') return err.error
    if (err.error?.message) return err.error.message
    if (err.message) return err.message
    try { return JSON.stringify(err) } catch { return String(err) }
}

// Chemin affiché au joueur avec des \ comme dans l'explorateur Windows
function cheminWindows(chemin) {
    return String(chemin).split('/').join('\\')
}

function echapper(texte) {
    return String(texte).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
}

// Ce que le joueur peut faire, selon le type d'erreur
function conseilErreur(message, dossier) {
    if (/EPERM|EACCES|EBUSY|ENOENT|operation not permitted|permission denied|resource busy/i.test(message)) {
        return 'Ton antivirus (Norton, Avast…) bloque ou supprime des fichiers du jeu. Ajoute le dossier ' +
            `<b>${dossier}</b> aux exclusions de ton antivirus, puis relance Jouer.`
    }
    if (/ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket|network|fetch failed|timeout|aborted/i.test(message)) {
        return 'Le téléchargement a été coupé. Vérifie ta connexion internet (un antivirus peut aussi la ralentir) ' +
            'et relance Jouer : le launcher reprend là où il s\'était arrêté.'
    }
    if (/java/i.test(message)) {
        return 'Java ne s\'est pas installé correctement. Ton antivirus l\'a peut-être supprimé : ajoute ' +
            `<b>${dossier}</b> à ses exclusions, puis relance Jouer.`
    }
    return `Relance Jouer. Si l'erreur revient, envoie le fichier <b>${dossier}\\erreurs-launcher.txt</b> à un admin.`
}

// Le journal ne doit jamais contenir le jeton Microsoft (il permettrait d'utiliser le compte du joueur)
function masquerSecrets(texte) {
    return texte
        .replace(/(--accessToken[\s,"']+)[^\s,"']+/gi, '$1[caché]')
        .replace(/(--clientId[\s,"']+)[^\s,"']+/gi, '$1[caché]')
        .replace(/(--xuid[\s,"']+)[^\s,"']+/gi, '$1[caché]')
}

function ecrireJournalJeu(dossier, texte) {
    try {
        fs.mkdirSync(dossier, { recursive: true })
        fs.writeFileSync(`${dossier}/dernier-lancement.txt`, texte)
    } catch { /* pas grave */ }
}

// Le jeu s'est-il fermé tout seul ? Si oui, explication simple. Sinon (le joueur a quitté) : null.
function diagnosticPlantage(sortie, dossier) {
    if (/Could not reserve enough space|Error occurred during initialization of VM|Invalid maximum heap size/i.test(sortie)) {
        return 'Ton PC n\'a pas assez de mémoire libre pour la RAM choisie. Ouvre les paramètres du launcher ' +
            '(roue en bas à droite), puis Java, et baisse la RAM maximum (essaie 4 Go). Ferme aussi les autres programmes.'
    }
    if (/OutOfMemoryError|GC overhead limit/i.test(sortie)) {
        return 'Le jeu a manqué de mémoire. Ouvre les paramètres du launcher (roue en bas à droite), puis Java, ' +
            'et monte la RAM maximum à 6 Go si ton PC a 12 Go ou plus.'
    }
    if (/EPERM|EACCES|AccessDenied|Access is denied|Accès refusé|ZipException|zip END header|invalid LOC header/i.test(sortie)) {
        return 'Des fichiers du jeu sont abîmés ou bloqués, souvent par un antivirus (Norton, Avast…). Ajoute ' +
            `<b>${dossier}</b> aux exclusions de ton antivirus, puis relance Jouer : ` +
            'le launcher retélécharge ce qui manque.'
    }
    if (/Incompatible mods? found|requires .* which is missing|Mod resolution failed/i.test(sortie)) {
        return 'Un mod refuse de se lancer (mods incompatibles). Préviens un admin et envoie-lui le fichier ci-dessous.'
    }
    let rapport = sortie.match(/Crash report saved to:?[\s#@!]*(\S+\.txt)/i)
    if (rapport) {
        return 'Minecraft a planté. Envoie à un admin le fichier ci-dessous et le rapport de plantage : ' +
            `<b>${echapper(rapport[1])}</b>`
    }
    // (Plus de message quand le jeu se ferme sans trace d'erreur : c'est le joueur qui l'a fermé.)
    if (false) {
        return 'Minecraft s\'est fermé sans prévenir. Si tu ne l\'as pas fermé toi-même : baisse la RAM dans les ' +
            'paramètres du launcher (roue en bas à droite, Java), vérifie ton antivirus, puis relance Jouer.'
    }
    return null
}

/**
 * 5/12 (Eddy : « enlever le "jeu s’est fermé" quand c’est toi qui quittes le jeu, ça croit que c’est le jeu qui a crash ») :
 * minecraft-java-core ne donne pas le code de sortie de Java (son événement « close » renvoie toujours le texte
 * « Minecraft closed »), donc « code ≠ 0 » était TOUJOURS vrai : chaque fermeture passait pour un plantage.
 * On écoute ici le vrai processus Java au moment où la bibliothèque le crée (spawn), sans rien changer à son lancement.
 * Rend une fonction qui retire l’écoute (à appeler dès que le jeu est lancé ou que le lancement a échoué).
 */
function ecouterSortieJava(surSortie) {
    const cp = require('child_process')
    const original = cp.spawn
    let actif = true
    const retirer = () => { if (actif) { actif = false; if (cp.spawn === espion) cp.spawn = original } }
    function espion(commande, args, ...reste) {
        const enfant = original.call(this, commande, args, ...reste)
        try {
            if (actif && Array.isArray(args) && args.some(a => /KnotClient|net\.minecraft\.client\.main\.Main/.test(String(a)))) {
                retirer()
                enfant.once('exit', (code, signal) => { try { surSortie(code, signal) } catch { } })
            }
        } catch { /* l’écoute ne doit jamais empêcher le jeu de démarrer */ }
        return enfant
    }
    try { cp.spawn = espion } catch { actif = false }
    return retirer
}

/** Un rapport de plantage (crash-reports/*.txt) ou un plantage de Java (hs_err_pid*.log) écrit depuis le clic sur Jouer ? */
function rapportPlantageRecent(dossierInstance, depuis) {
    const recents = []
    const chercher = (dossier, motif) => {
        try {
            for (const f of fs.readdirSync(dossier)) {
                if (!motif.test(f)) continue
                const chemin = `${dossier}/${f}`
                try { if (fs.statSync(chemin).mtimeMs >= depuis - 2000) recents.push(chemin) } catch { }
            }
        } catch { /* pas de dossier : pas de rapport */ }
    }
    chercher(`${dossierInstance}/crash-reports`, /^crash-.*\.txt$/i)
    chercher(dossierInstance, /^hs_err_pid.*\.log$/i)
    return recents[0] || null
}

/**
 * Le jeu a-t-il vraiment planté ? Rend le message à montrer, ou null (le joueur a quitté : aucun message).
 *  - code 0 : le joueur a quitté (bouton Quitter, croix de la fenêtre) → jamais de message ;
 *  - un rapport de plantage écrit pendant cette partie → vrai plantage ;
 *  - sinon (code ≠ 0 ou inconnu) : seulement les erreurs sûres (mémoire, mods incompatibles), et les fichiers bloqués
 *    seulement si le jeu s’est arrêté pendant son démarrage (moins de 3 minutes).
 */
function plantageReel(code, sortie, dossierWindows, dossierInstance, debut) {
    if (code === 0) return null
    const rapport = rapportPlantageRecent(dossierInstance, debut)
    if (rapport) {
        return 'Minecraft a planté. Envoie à un admin le fichier ci-dessous et le rapport de plantage : ' +
            `<b>${echapper(cheminWindows(rapport))}</b>`
    }
    const sur = sortie.split('\n').filter(l => !/Crash report saved to/i.test(l)).join('\n')
    const message = diagnosticPlantage(sur, dossierWindows)
    if (!message) return null
    const fichiersBloques = /EPERM|EACCES|AccessDenied|Access is denied|Accès refusé|ZipException|zip END header|invalid LOC header/i.test(sur)
        && !/Could not reserve enough space|Error occurred during initialization of VM|Invalid maximum heap size|OutOfMemoryError|GC overhead limit|Incompatible mods? found|requires .* which is missing|Mod resolution failed/i.test(sur)
    if (fichiersBloques && Date.now() - debut > 3 * 60000) return null
    return message
}

// Garde une trace des erreurs pour pouvoir les envoyer à un admin
function journaliserErreur(dossier, message) {
    try {
        fs.mkdirSync(dossier, { recursive: true })
        fs.appendFileSync(`${dossier}/erreurs-launcher.txt`, `[${new Date().toLocaleString('fr-FR')}] ${message}\n`)
    } catch { /* pas grave */ }
}

class Home {
    static id = "home";
    async init(config) {
        this.config = config;
        this.db = new database();
        this.news()
        this.socialLick()
        this.instancesSelect()
        initRailTest(this.db) // 21/11 : serveur PokéFaction Test sur la 2e case du rail (Eddy et xkeijiro seulement)
        this.boutonMaj()
    }

    // 3.4.0 : deux flèches à côté de Jouer : le launcher est-il à jour ? Sinon, la nouvelle version s'installe.
    boutonMaj() {
        const bouton = document.querySelector('.maj-btn'), etat = document.querySelector('.maj-etat')
        if (!bouton || !etat) return
        let effacer = null
        const montrer = (texte, classe) => {
            clearTimeout(effacer)
            etat.textContent = texte
            etat.className = 'maj-etat visible ' + (classe || '')
            if (classe !== 'nouvelle') effacer = setTimeout(() => { etat.className = 'maj-etat' }, 5000)
        }
        bouton.addEventListener('click', async e => {
            e.stopPropagation()
            if (bouton.classList.contains('tourne') || this.lancementEnCours) return
            bouton.classList.add('tourne')
            montrer('Vérification…')
            const debut = Date.now()
            let res = null
            try { res = await ipcRenderer.invoke('maj-verifier') } catch (err) { res = { erreur: String(err) } }
            // Les flèches tournent au moins un tour complet (sinon on ne voit rien)
            await new Promise(r => setTimeout(r, Math.max(0, 900 - (Date.now() - debut))))
            bouton.classList.remove('tourne')
            if (res?.version && !res.aJour) {
                montrer(`Nouvelle version ${res.version} : installation…`, 'nouvelle')
                this.installerDepuisBouton(res.version, montrer)
            } else if (res?.aJour) {
                montrer(`✓ Launcher à jour (version ${res.version})`, 'ok')
            } else {
                montrer('Vérification impossible : regarde ta connexion internet.', 'erreur')
            }
        })
    }

    installerDepuisBouton(version, montrer) {
        this.majEnCours = true
        document.querySelector('.play-instance').style.display = 'none'
        document.querySelector('.info-starting-game').style.display = 'block'
        etapeJeu('launcher')
        this.progression(`Recherche de la nouvelle version…`)
        ipcRenderer.removeAllListeners('maj-progression')
        ipcRenderer.removeAllListeners('maj-installation')
        ipcRenderer.removeAllListeners('maj-erreur')
        ipcRenderer.on('maj-progression', (_, p) => {
            this.progression(`Téléchargement de la nouvelle version`, Math.round(p.percent || 0), 100)
            infosDl({ fait: p.transferred || 0, total: p.total || 0, vitesse: p.bytesPerSecond || 0, reste: p.bytesPerSecond > 0 && p.total > p.transferred ? (p.total - p.transferred) / p.bytesPerSecond : undefined })
        })
        ipcRenderer.on('maj-installation', () => { infosDl({}); this.progression('Installation… le launcher redémarre tout seul') })
        ipcRenderer.on('maj-erreur', () => {
            this.majEnCours = false
            // 3.7.25 : la carte reste, en rouge, avec Réessayer (relance le même téléchargement) et Fermer (retour au bouton Jouer)
            erreurJeu('Le téléchargement n\'a pas pu se faire. Réessaie, ou plus tard.', () => this.installerDepuisBouton(version, montrer), 'Mise à jour du launcher impossible')
        })
        ipcRenderer.send('maj-installer')
    }

    async news() {
        let liste = document.querySelector('.news-list');
        if (!liste) return; // 3.7.25 (Eddy) : plus de photos sur l'accueil (remplacées par les réseaux) : rien à charger
        let news = await config.getNews(this.config).then(res => res).catch(err => false);
        // Images : seulement des liens https (hébergées avec le launcher sur GitHub) ; sinon une image du serveur
        const parDefaut = ['assets/images/default/connexion.jpg', 'assets/images/default/paysage.png'];
        const premiereImage = (n, i) => {
            let urls = (Array.isArray(n.images) ? n.images : n.images ? [n.images] : n.image ? [n.image] : [])
                .filter(u => typeof u === 'string' && u.startsWith('https://'));
            return urls.length ? encodeURI(urls[0]) : parDefaut[i % parDefaut.length];
        };
        const texte = (s) => echapper(String(s || ''));
        if (!news || !news.length) {
            news = [{ title: news ? 'Aucune actualité pour le moment' : 'Actualités indisponibles',
                content: news ? 'Tu pourras suivre ici toutes les nouveautés du serveur.' : 'Vérifie ta connexion internet.', publish_date: new Date() }];
        }
        // 6.4.2 (Eddy : « mets juste des images, plus de mises à jour, écris rien ») : une galerie d'images, sans titre ni texte.
        // Toutes les images de web/articles sont mises à la suite (5 au plus) ; un clic = l'image en grand.
        let images = [];
        for (const n of news) for (const u of (Array.isArray(n.images) ? n.images : n.images ? [n.images] : n.image ? [n.image] : []))
            if (typeof u === 'string' && u.startsWith('https://') && !images.includes(u)) images.push(encodeURI(u));
        // 3.4.7 : aucune image dans web/articles = pas d'actus (plus d'image de secours) ; 3.4.8 : le logo et Jouer ne bougent pas pour autant
        if (!images.length) { liste.style.display = 'none'; return; }
        images = images.slice(0, 12); // 1/12 : les 9 photos d'Eddy (avant : 6 au plus)
        // 3.4.6 (Eddy : « refais les actus ») : un diaporama (grande image qui change toute seule, vignettes en dessous)
        diaporama(liste, images, url => this.ouvrirArticle({ title: '', content: '' }, url, null));
        // Fermer l'article : croix, clic à côté, Échap
        let fond = document.querySelector('.article-ouvert');
        fond.addEventListener('click', e => { if (e.target === fond || e.target.closest('.article-fermer')) fond.classList.remove('ouvert'); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') fond.classList.remove('ouvert'); });
    }

    ouvrirArticle(n, image, date) {
        let fond = document.querySelector('.article-ouvert');
        fond.querySelector('.article-image').style.backgroundImage = `url("${image}")`;
        fond.querySelector('.article-date').textContent = date ? `${date.day} ${date.month} ${date.year}` : '';
        fond.classList.toggle('image-seule', !date);
        fond.querySelector('.article-titre').textContent = n.title || '';
        let corps = fond.querySelector('.article-texte');
        corps.textContent = '';
        for (let ligne of String(n.content || '').split('\n')) {
            let p = document.createElement('p');
            p.textContent = ligne;
            corps.appendChild(p);
        }
        fond.querySelector('.article-auteur').textContent = n.author ? 'Par ' + n.author : '';
        fond.classList.add('ouvert');
    }

    socialLick() {
        document.querySelectorAll('.social-block').forEach(e => {
            e.addEventListener('click', () => {
                const url = e.dataset.url;
                if ('https:' !== new URL(url).protocol) return;
                shell.openExternal(url)
            })
        })
    }

    async instancesSelect() {
        let configClient = await this.db.readData('configClient')
        let auth = await this.db.readData('accounts', configClient.account_selected)
        let instancesList = await config.getInstanceList()
        let instanceSelect = instancesList.find(i => i.name == configClient?.instance_select) ? configClient?.instance_select : null

        let instanceBTN = document.querySelector('.play-instance')
        let instancePopup = document.querySelector('.instance-popup')
        let instancesListPopup = document.querySelector('.instances-List')
        let instanceCloseBTN = document.querySelector('.close-popup')

        if (instancesList.length === 1) {
            document.querySelector('.instance-select').style.display = 'none'
            instanceBTN.style.paddingRight = '0'
        }

        if (!instanceSelect) {
            let newInstanceSelect = instancesList.find(i => i.whitelistActive == false)
            let configClient = await this.db.readData('configClient')
            configClient.instance_select = newInstanceSelect.name
            instanceSelect = newInstanceSelect.name
            await this.db.updateData('configClient', configClient)
        }

        for (let instance of instancesList) {
            if (instance.whitelistActive) {
                let whitelist = instance.whitelist.find(whitelist => whitelist == auth?.name)
                if (whitelist !== auth?.name) {
                    if (instance.name == instanceSelect) {
                        let newInstanceSelect = instancesList.find(i => i.whitelistActive == false)
                        let configClient = await this.db.readData('configClient')
                        configClient.instance_select = newInstanceSelect.name
                        instanceSelect = newInstanceSelect.name
                        setStatus(newInstanceSelect.status)
                        await this.db.updateData('configClient', configClient)
                    }
                }
            } else console.log(`Initializing instance ${instance.name}...`)
            if (instance.name == instanceSelect) {
                setStatus(instance.status)
                this.afficherVersion(instance)
            }
        }
        // 1/12 soir : dès l'ouverture, le bouton montre le bon état pour ce compte (Jouer, ou le cadenas « Bientôt »)
        try { await this.instancePermise(instancesList) } catch (err) { console.error('instance permise', err) }

        // Statut du serveur rafraîchi toutes les minutes (seulement quand l'accueil est affiché)
        setInterval(async () => {
            if (!document.querySelector('.home.active') || document.hidden) return
            try { await this.instancePermise() } catch (err) { console.error('instance permise', err) } // liste fraîche : l'heure d'ouverture passe toute seule
            let configClient = await this.db.readData('configClient')
            let instance = instancesList.find(i => i.name == configClient?.instance_select)
            if (instance) setStatus(instance.status)
        }, 60000)
        // 1/12 : retour sur l'accueil (après une connexion ou un changement de compte) : le pack affiché suit le compte
        const accueil = document.querySelector('.home')
        if (accueil) new MutationObserver(() => {
            if (accueil.classList.contains('active')) {
                this.instancePermise().catch(err => console.error('instance permise', err))
                this.lancerPreparation() // 11/12 : un compte vient de se connecter : son pack se prépare en fond
            }
        }).observe(accueil, { attributes: true, attributeFilter: ['class'] })
        // 11/12 (Eddy : « que le clic sur Jouer lance le jeu tout de suite ») : le jeu se prépare en fond dès l'ouverture
        // (fichiers vérifiés, mises à jour téléchargées), puis toutes les 10 minutes si le modpack a changé en ligne
        setTimeout(() => this.lancerPreparation(), 2500)
        setInterval(() => this.lancerPreparation(), 10 * 60000)

        instancePopup.addEventListener('click', async e => {
            let configClient = await this.db.readData('configClient')

            if (e.target.classList.contains('instance-elements')) {
                let newInstanceSelect = e.target.id
                let activeInstanceSelect = document.querySelector('.active-instance')

                if (activeInstanceSelect) activeInstanceSelect.classList.toggle('active-instance');
                e.target.classList.add('active-instance');

                configClient.instance_select = newInstanceSelect
                await this.db.updateData('configClient', configClient)
                instanceSelect = instancesList.filter(i => i.name == newInstanceSelect)
                instancePopup.style.display = 'none'
                let instance = await config.getInstanceList()
                let options = instance.find(i => i.name == configClient.instance_select)
                this.afficherVersion(options)
                await setStatus(options.status)
            }
        })

        instanceBTN.addEventListener('click', async e => {
            let configClient = await this.db.readData('configClient')
            let instanceSelect = configClient.instance_select
            let auth = await this.db.readData('accounts', configClient.account_selected)

            if (e.target.classList.contains('instance-select')) {
                instancesListPopup.innerHTML = ''
                for (let instance of instancesList) {
                    if (instance.whitelistActive) {
                        instance.whitelist.map(whitelist => {
                            if (whitelist == auth?.name) {
                                if (instance.name == instanceSelect) {
                                    instancesListPopup.innerHTML += `<div id="${instance.name}" class="instance-elements active-instance">${instance.name}</div>`
                                } else {
                                    instancesListPopup.innerHTML += `<div id="${instance.name}" class="instance-elements">${instance.name}</div>`
                                }
                            }
                        })
                    } else {
                        if (instance.name == instanceSelect) {
                            instancesListPopup.innerHTML += `<div id="${instance.name}" class="instance-elements active-instance">${instance.name}</div>`
                        } else {
                            instancesListPopup.innerHTML += `<div id="${instance.name}" class="instance-elements">${instance.name}</div>`
                        }
                    }
                }

                instancePopup.style.display = 'flex'
            }

            if (!e.target.classList.contains('instance-select')) this.startGame()
        })

        instanceCloseBTN.addEventListener('click', () => instancePopup.style.display = 'none')
    }

    /**
     * 11/12 : prépare le jeu en fond (utils/preparation-jeu.js), jamais pendant un lancement, une partie ou une mise à jour du
     * launcher, et seulement pour le pack du compte connecté. Ne montre rien : si le joueur clique sur Jouer pendant ce temps,
     * la barre de progression la suit.
     */
    async lancerPreparation() {
        try {
            if (this.lancementEnCours || this.majEnCours || document.body.classList.contains('en-jeu') || preparationEnCours()) return
            // nouvelle version du launcher ? (seulement retenu ici : installée au clic sur Jouer, comme avant)
            const connue = await ipcRenderer.invoke('maj-connue').catch(() => null)
            if (!connue || Date.now() - connue.quand > 9 * 60000) await ipcRenderer.invoke('maj-avant-jeu').catch(() => null)
            const cc = await this.db.readData('configClient')
            const auth = cc?.account_selected != null ? await this.db.readData('accounts', cc.account_selected) : null
            if (!auth) return
            const liste = await config.getInstanceList()
            const nom = await this.instancePermise(liste)
            const instance = liste.find(i => i.name == nom)
            if (!instance || fermeture(instance)) return
            const chemin = await dossierJeu(this.config.dataDirectory)
            // revu juste avant de commencer (sans attente entre les deux) : jamais en même temps qu'un clic sur Jouer
            if (this.lancementEnCours || this.majEnCours || document.body.classList.contains('en-jeu') || preparationEnCours()) return
            await preparerJeu({ chemin, instance, configClient: cc })
            if (!this.lancementEnCours) preparerFondSuivant(`${chemin}/instances/${instance.name}`).catch(() => { })
        } catch (err) { console.error('préparation du jeu', err) }
    }

    afficherVersion(instance) {
        let version = document.querySelector('.hero-version')
        if (version && instance?.loader) version.textContent = `${instance.loader.minecraft_version} · ${instance.sous_titre || 'Cobbleverse'}`
    }

    // Mise à jour du launcher lancée depuis JOUER : progression dans la barre, puis redémarrage automatique
    mettreAJourLauncher(version) {
        document.querySelector('.play-instance').style.display = 'none'
        document.querySelector('.info-starting-game').style.display = 'block'
        etapeJeu('launcher')
        this.progression(`Recherche de la nouvelle version…`)
        ipcRenderer.removeAllListeners('maj-progression')
        ipcRenderer.removeAllListeners('maj-installation')
        ipcRenderer.removeAllListeners('maj-erreur')
        ipcRenderer.on('maj-progression', (_, p) => {
            this.progression(`Téléchargement de la nouvelle version`, Math.round(p.percent || 0), 100)
            infosDl({ fait: p.transferred || 0, total: p.total || 0, vitesse: p.bytesPerSecond || 0, reste: p.bytesPerSecond > 0 && p.total > p.transferred ? (p.total - p.transferred) / p.bytesPerSecond : undefined })
        })
        ipcRenderer.on('maj-installation', () => { infosDl({}); this.progression('Installation… le launcher redémarre tout seul') })
        ipcRenderer.on('maj-erreur', () => {
            // Impossible de mettre à jour maintenant : on joue quand même avec la version actuelle
            this.majEnCours = false
            this.progression('Mise à jour impossible pour le moment, lancement du jeu…')
            setTimeout(() => this.startGame(true), 1500)
        })
        ipcRenderer.send('maj-installer')
    }

    // Barre de progression : texte, pourcentage, remplissage (ou animation d'attente si max = 0)
    progression(texte, valeur = 0, max = 0) {
        preparerCarte()
        document.querySelector('.info-starting-game-text').textContent = texte
        let pourcent = document.querySelector('.info-pourcent')
        let barre = document.querySelector('.barre')
        if (max > 0) {
            let p = Math.max(0, Math.min(100, valeur / max * 100))
            pourcent.textContent = `${p.toFixed(0)} %`
            barre.classList.remove('attente')
            barre.querySelector('.barre-remplie').style.setProperty('--p', `${p}%`)
        } else {
            pourcent.textContent = ''
            barre.classList.add('attente')
        }
    }

    // Un seul lancement à la fois : avant, chaque clic sur JOUER pendant les vérifications (Microsoft lent ou en
    // panne) lançait un Minecraft de plus. Le bouton est caché tout de suite et réaffiché si on ne lance pas.
    async startGame(sansMaj = false) {
        if (this.lancementEnCours) return
        this.lancementEnCours = true
        const bouton = document.querySelector('.play-instance'), boite = document.querySelector('.info-starting-game')
        bouton.style.display = 'none'
        boite.style.display = 'block'
        this.resteLib = false
        etapeJeu('preparation')
        this.progression('Préparation…')
        let lance = false
        try {
            lance = await this.demarrerJeu(sansMaj)
        } finally {
            if (!lance) {
                this.lancementEnCours = false
                if (!this.majEnCours) { bouton.style.display = 'flex'; boite.style.display = 'none' }
            }
        }
    }

    /**
     * 1/12 (Eddy : « je me suis connecté sur mes autres comptes et j'ai accès ») : le pack choisi doit être permis au compte
     * connecté (liste blanche de l'instance). Sinon on passe sur le pack ouvert à tous (cadenas « Bientôt » avant l'ouverture).
     * Avant, ce contrôle ne se faisait qu'au démarrage du launcher : un compte ajouté ensuite gardait le pack du compte précédent.
     * Rend le nom du pack retenu.
     */
    async instancePermise(liste) {
        const cc = await this.db.readData('configClient')
        const auth = await this.db.readData('accounts', cc?.account_selected)
        const instances = liste || await config.getInstanceList()
        const permise = i => !i.whitelistActive || (Array.isArray(i.whitelist) && i.whitelist.includes(auth?.name))
        const choisie = instances.find(i => i.name == cc?.instance_select)
        // 1/12 soir (Eddy : « j'ai toujours Jouer ») : le bouton (Jouer / cadenas « Bientôt ») est remis à jour à chaque fois,
        // même quand le pack ne change pas ; avant, il ne l'était qu'après un clic sur Jouer
        if (choisie && permise(choisie)) { await appliquerFermeture(choisie.name).catch(() => { }); return choisie.name }
        const autre = instances.find(i => !i.whitelistActive) || instances.find(permise)
        if (!autre) return null
        cc.instance_select = autre.name
        await this.db.updateData('configClient', cc)
        try { this.afficherVersion(autre); setStatus(autre.status) } catch (err) { console.error('instance permise', err) }
        await appliquerFermeture(autre.name).catch(() => { })
        return autre.name
    }

    /** Prépare et lance le jeu. true = le jeu est lancé (la fin du lancement est gérée par close / error). */
    async demarrerJeu(sansMaj) {
        // 3.7.23 (v57-perf, Eddy : « que le launcher soit plus rapide ») : la liste des packs, la config (maintenance) et la
        // recherche d'une nouvelle version du launcher partent EN MÊME TEMPS ; avant, l'une après l'autre, et la liste des
        // packs était relue 3 fois. Les contrôles restent les mêmes, dans le même ordre, sur des données aussi fraîches.
        const listeDemandee = config.getInstanceList()
        const configDemandee = config.GetConfig().catch(() => null)
        // 11/12 : une recherche de moins de 10 minutes (écran de démarrage, ou faite en fond) qui n'a rien trouvé n'est pas refaite
        const majDemandee = sansMaj ? Promise.resolve(null) : ipcRenderer.invoke('maj-connue').catch(() => null).then(c =>
            (c && !c.version && Date.now() - c.quand < 10 * 60000) ? null : ipcRenderer.invoke('maj-avant-jeu')).catch(() => null)
        let liste = null
        // 1/12 : jamais le pack d'un autre compte (liste blanche revue au moment de lancer, avec des données fraîches)
        try { liste = await listeDemandee; await this.instancePermise(liste) } catch (e) {
            console.error('[Instance permise]', e)
            new popup().openPopup({ title: 'Vérification impossible', content: 'Le launcher n’a pas pu vérifier ton accès au serveur. Vérifie ta connexion internet, puis réessaie.', color: 'var(--or)', options: true })
            return false
        }
        // 22/11 : serveur fermé (fin de la bêta) ? Rien n'est lancé, même si l'accueil n'a pas encore été mis à jour.
        try {
            const cc = await this.db.readData('configClient')
            const f = fermeture((liste || await config.getInstanceList()).find(i => i.name == cc?.instance_select))
            if (f) {
                appliquerFermeture(cc.instance_select).catch(() => { })
                new popup().openPopup({ title: f.titre, content: f.message, color: 'var(--or)', options: true })
                return false
            }
        } catch (e) { console.error('[Fermeture]', e) }
        // Maintenance en cours ? (activée par le PokéFaction Panel pendant les mises à jour du serveur)
        try {
            let conf = await configDemandee
            if (conf && enMaintenance(conf)) {
                new popup().openPopup({ title: 'Maintenance en cours', content: texteMaintenance(conf) + '<br>Réessaie dans quelques minutes.', color: 'red', options: true })
                return
            }
        } catch (e) { }
        // Nouvelle version du launcher ? Installée avant de jouer (le launcher redémarre tout seul).
        // Les mods, eux, sont vérifiés à chaque lancement (liste relue en ligne juste en dessous).
        if (!sansMaj) {
            let maj = await majDemandee
            if (maj?.version) { this.majEnCours = true; this.mettreAJourLauncher(maj.version); return false }
        }
        let launch = new Launch()
        let configClient = await this.db.readData('configClient')
        let instance = Array.isArray(liste) && liste.length ? liste : await config.getInstanceList()
        let authenticator = await this.db.readData('accounts', configClient.account_selected)
        let options = instance.find(i => i.name == configClient.instance_select)

        let playInstanceBTN = document.querySelector('.play-instance')
        let infoStartingBOX = document.querySelector('.info-starting-game')
        let infoStarting = document.querySelector(".info-starting-game-text")
        let progressBar = document.querySelector('.progress-bar')

        let chemin = await dossierJeu(this.config.dataDirectory)
        // 3.7.23 (v57-perf) : l'image de l'écran de chargement (téléchargée) se prépare pendant la connexion au compte, au lieu
        // d'attendre après ; on attend qu'elle soit posée juste avant de lancer le jeu (plus bas)
        const ecranChargement = appliquerEcranChargement(`${chemin}/instances/${options.name}`).catch(err => console.error('écran de chargement', err))

        // Comptes PokéFaction : ticket de jeu (12 h) que le serveur vérifie quand on se connecte
        if (this.config.auth === 'pokefaction') {
            playInstanceBTN.style.display = "none"
            infoStartingBOX.style.display = "block"
            this.progression('Connexion au compte PokéFaction…')
            try {
                if (!authenticator?.pokefaction?.session) throw new Error('Session expirée : reconnecte-toi.')
                let api = new PokeFactionAPI(this.config.pokefaction_api)
                if (authenticator.meta?.type === 'Xbox') {
                    // Compte Microsoft : on revérifie auprès de Mojang (suit aussi un changement de pseudo)
                    // Si Microsoft / Mojang ne répondent pas, on garde la session PokéFaction déjà enregistrée
                    try {
                        let reponse = await api.microsoft(authenticator)
                        authenticator.pokefaction = { session: reponse.session, pseudo: reponse.pseudo, type: reponse.type }
                        await this.db.updateData('accounts', authenticator, authenticator.ID)
                    } catch (err) {
                        if (/^Session expirée/.test(err.message)) throw err
                        console.error('[Compte] vérification Microsoft impossible, session gardée :', err.message)
                    }
                }
                let ticket = await api.ticket(authenticator.pokefaction.session)
                let serveurs = [options.status?.ip, ...(options.serveurs_pokefaction || [])].filter(Boolean)
                ecrireTicket(`${chemin}/instances/${options.name}`, ticket, serveurs)
            } catch (err) {
                playInstanceBTN.style.display = "flex"
                infoStartingBOX.style.display = "none"
                infoStarting.innerHTML = `Vérification`
                if (/^Session expirée/.test(err.message)) {
                    await this.db.deleteData('accounts', authenticator?.ID)
                    configClient.account_selected = null
                    await this.db.updateData('configClient', configClient)
                    document.getElementById(`${authenticator?.ID}`)?.remove()
                    changePanel('login')
                }
                new popup().openPopup({ title: 'Compte PokéFaction', content: err.message, color: 'red', options: true })
                return false
            }
        }

        // 11/12 : préparation en fond pas finie (ex. mise à jour du modpack en train de se télécharger) : on la laisse finir en
        // montrant sa progression (sinon deux téléchargements du même fichier en même temps), avant de toucher aux fichiers du jeu
        if (preparationEnCours()) {
            const mo = n => (n / 1048576).toFixed(n > 10485760 ? 0 : 1)
            etapeJeu('verification')
            this.progression('Préparation du jeu…')
            const retirer = surPreparation(e => {
                if (e.total > 0 && !e.fin) { etapeJeu('telechargement'); infosDl({ fait: e.fait, total: e.total, reste: resteEstime(e.fait, e.total) }); this.progression(`Téléchargement des nouveaux fichiers`, e.fait, e.total) }
            })
            try { await attendrePreparation() } finally { retirer() }
            this.progression('Préparation…')
        }
        // 5/12 : les derniers réglages du joueur (touches, vidéo, son, packs, minimap) remis dans ce pack s'il ne les a pas
        try {
            const remis = restaurerReglagesJoueur(chemin, options.name, authenticator?.name)
            if (remis.length) console.log('[réglages] remis dans ' + options.name + ' :', remis.join(', '))
        } catch (err) { console.error('réglages du joueur', err) }
        // Graphismes choisis dans les paramètres (PC faible / équilibré / beau)
        // 5/12 : appliqués UNE fois par choix (et par joueur), plus à chaque Jouer : avant, le mode « Automatique » (par défaut)
        // remettait à chaque lancement la distance d'affichage, les particules, les ombres… choisies dans le jeu
        try {
            const choix = `${configClient.graphismes || 'auto'}@${configClient.graphismes_instant || 0}`
            const qui = String(authenticator?.name || '').toLowerCase()
            const faits = configClient.graphismes_faits || {}
            if (faits[qui] !== choix && appliquerGraphismes(`${chemin}/instances/${options.name}`, configClient.graphismes)) {
                configClient.graphismes_faits = { ...faits, [qui]: choix }
                await this.db.updateData('configClient', configClient)
            }
        } catch (err) { console.error('graphismes', err) }
        // 4.3 : musique à 20 % pour tout le monde, une seule fois (ensuite chacun la règle comme il veut)
        try {
            const opts = `${chemin}/instances/${options.name}/options.txt`
            if (!configClient.musique20 && fs.existsSync(opts)) {
                let t = fs.readFileSync(opts, 'utf8')
                t = /^soundCategory_music:/m.test(t) ? t.replace(/^soundCategory_music:.*$/m, 'soundCategory_music:0.2') : t.replace(/\s*$/, '\nsoundCategory_music:0.2\n')
                fs.writeFileSync(opts, t)
                configClient.musique20 = true
                await this.db.updateData('configClient', configClient)
            }
        } catch (err) { console.error('musique', err) }
        // Écran de chargement du jeu : logo PokéFaction sur fond sombre (au lieu du logo Mojang sur fond rouge)
        await ecranChargement
        try { await appliquerDemarrageRapide(`${chemin}/instances/${options.name}`) } catch (err) { console.error('démarrage rapide', err) }
        // v53 (Eddy 6/12) : narrateur coupé à chaque Jouer (narrator:0, narratorHotkey:false, onboardAccessibility:false)
        try { if (appliquerNarrateurCoupe(`${chemin}/instances/${options.name}`)) console.log('[narrateur] coupé') } catch (err) { console.error('narrateur', err) }

        // Skin choisi dans le launcher : le mod PokéFaction l'envoie au serveur en arrivant
        try {
            let dossierPF = `${chemin}/instances/${options.name}/pokefaction`
            fs.mkdirSync(dossierPF, { recursive: true })
            let choixSkin = configClient.skins?.[String(authenticator?.name || '').toLowerCase()] || { type: 'auto' }
            fs.writeFileSync(`${dossierPF}/skin.json`, JSON.stringify(choixSkin))
        } catch (err) { console.error('skin.json', err) }

        let opt = {
            url: options.url,
            authenticator: authenticator,
            timeout: 30000, // Norton & co ralentissent chaque connexion : 10 s ne suffisaient pas
            path: chemin,
            instance: options.name,
            version: options.loader.minecraft_version,
            detached: configClient.launcher_config.closeLauncher == "close-all" ? false : true,
            downloadFileMultiple: configClient.launcher_config.download_multi,
            intelEnabledMac: configClient.launcher_config.intelEnabledMac,

            loader: {
                type: options.loader.loader_type,
                build: options.loader.loader_version,
                enable: options.loader.loader_type == 'none' ? false : true
            },

            verify: options.verify,

            ignored: [...options.ignored],

            java: {
                path: configClient.java_config.java_path,
            },

            // 3.7.23 : sans le doublon MaxGCPauseMillis=200 (voir utils/memoire-jeu.js)
            // 11/12 : + archive CDS de Java (utils/cds-java.js), seulement avec le Java du launcher et si son archive de base existe
            // 11/12 (optimisation, aide A) : « dynamic resources » de ModernFix. Sa ligne dans config/modernfix-mixins.properties
            // n’était jamais lue (le jeu part du dossier du launcher, pas de celui de l’instance) : forcée ici. Mesuré : −7 s au chargement.
            JVM_ARGS: [...argumentsJvm([...(options.jvm_args || []), '-Dmodernfix.config.mixin.perf.dynamic_resources=true']),
                ...(configClient.java_config?.java_path ? [] : argumentsCds(chemin, options.name, javaDuJeu()))],
            GAME_ARGS: options.game_args ? options.game_args : [],

            screen: {
                width: configClient.game_config.screen_size.width,
                height: configClient.game_config.screen_size.height
            },

            // 3.7.23 : mémoire adaptée au PC tant que le joueur n'a pas choisi, jamais plus que ce que le PC peut donner
            memory: (() => {
                const m = memoireJeu(configClient.java_config?.java_memory, require('os').totalmem())
                return { min: `${Math.round(m.min * 1024)}M`, max: `${Math.round(m.max * 1024)}M` }
            })()
        }

        // 4.3 : PokéFaction Anti-Cheat, comme Vanguard : petite fenêtre d'analyse du jeu avant de le lancer,
        // puis une icône près de l'horloge pendant la partie (assets/js/windows/antiCheat.js)
        playInstanceBTN.style.display = "none"
        infoStartingBOX.style.display = "block"
        try {
            await ipcRenderer.invoke('anticheat-ouvrir').catch(() => false)
            const corrige = await analyserJeu(`${chemin}/instances/${options.name}`, p => {
                ipcRenderer.send('anticheat-progres', p)
                if (p.texte) this.progression('PokéFaction Anti-Cheat : ' + p.texte, p.pct ?? 0, 100)
            })
            ipcRenderer.send('anticheat-fermer')
            ipcRenderer.send('anticheat-actif')
            if (corrige.length) {
                // 30/11 (Eddy) : jamais le détail de ce qui a été trouvé
                const html = 'Un élément non autorisé a été retiré de ton jeu.<br>Si tu penses que c’est une erreur, contacte le staff sur Discord.'
                new popup().openPopup({ title: 'PokéFaction Anti-Cheat', content: html, color: 'red', options: true })
            }
        } catch (err) { console.error('anti-triche', err); ipcRenderer.send('anticheat-fermer') }

        // 3.5.1 : les fichiers inchangés depuis la dernière vérification ne sont pas relus (voir utils/empreintes-cache.js)
        const enregistrerEmpreintes = accelererVerification(chemin)
        // 3.5.2 : la fiche de Fabric est gardée sur le PC (le launcher restait figé sur « 23 / 23 Mo » quand le site de Fabric ramait),
        // et chaque étape du lancement est notée dans lancement-launcher.txt
        const journal = journalLancement(chemin)
        fabricSansAttente(chemin, journal)
        journal('Clic sur Jouer : lancement demandé')
        let dernierSigne = Date.now(), etape = 'préparation'
        const signe = (nom) => { dernierSigne = Date.now(); etape = nom }
        // une étape qui dure : on le dit (au lieu d'une barre figée), avec l'étape en cours
        const veille = setInterval(() => {
            if (jeuDemarre || !this.lancementEnCours) { clearInterval(veille); return }
            const s = Math.round((Date.now() - dernierSigne) / 1000)
            if (s >= 12) this.progression(`Encore un instant… (${etape}, ${s} s)`)
            if (s === 12 || s === 40) journal(`rien depuis ${s} s pendant : ${etape}`)
        }, 1000)
        // 5/12 : vrai code de sortie de Java (undefined = pas encore connu / écoute impossible)
        const debutJeu = Date.now()
        let codeSortie
        const retirerEcoute = ecouterSortieJava((code, signal) => { codeSortie = code; journal(`Java s’est arrêté (code ${code}${signal ? ', ' + signal : ''})`) })
        setTimeout(retirerEcoute, 60 * 60000) // jamais d’écoute oubliée si le jeu ne démarre pas (1 h : première installation lente)
        launch.Launch(opt);
        // Le jeu a-t-il démarré ? (après, une « erreur » de la bibliothèque n'est plus un problème de téléchargement)
        let jeuDemarre = false
        let jeuEnRoute = false // le jeu est allé jusqu'à sa fenêtre (son, textures) : ensuite, le fermer n'ouvre plus aucun message

        playInstanceBTN.style.display = "none"
        infoStartingBOX.style.display = "block"
        progressBar.style.display = "";
        this.progression('Préparation…')
        ipcRenderer.send('main-window-progress-load')

        launch.on('extract', extract => {
            signe('installation de Java'); journal('extraction (Java)', true)
            etapeJeu('installation', 'Java'); this.progression('Installation de Java…')
            ipcRenderer.send('main-window-progress-load')
            console.log(extract);
        });

        launch.on('progress', (progress, size, element) => {
            // 3.4.5 : des fichiers à télécharger = une mise à jour du JEU (mods, packs) : on le dit clairement, avec les Mo
            const mo = n => (n / 1048576).toFixed(n > 10485760 ? 0 : 1)
            journal(`téléchargement : ${mo(size)} Mo à récupérer`, true)
            if (size > 0 && progress >= size) {
                // tout est téléchargé : la barre ne reste plus figée sur « 23 / 23 Mo », on dit ce qui se passe ensuite
                signe('installation de la mise à jour')
                journal(`téléchargement fini (${mo(size)} Mo)`, true)
                etapeJeu('installation'); infosDl({})
                this.progression('Mise à jour téléchargée, préparation du lancement…')
            } else {
                signe('téléchargement')
                etapeJeu('telechargement')
                if (element) fichierJeu(element)
                infosDl({ fait: progress, total: size, ...(this.resteLib ? {} : { reste: resteEstime(progress, size) }) })
                this.progression(`Téléchargement des nouveaux fichiers`, progress, size)
            }
            this.majJeu = true
            ipcRenderer.send('main-window-progress', { progress, size })
            progressBar.value = progress;
            progressBar.max = size;
        });

        launch.on('check', (progress, size, element) => {
            signe('vérification des fichiers'); journal('vérification des fichiers', true)
            if (size > 0 && progress >= size) journal('vérification finie', true)
            etapeJeu('verification')
            if (element) fichierJeu(element)
            this.progression(this.majJeu ? 'Mise à jour installée, dernière vérification…' : 'On vérifie que ton jeu est complet…', progress, size)
            ipcRenderer.send('main-window-progress', { progress, size })
            progressBar.value = progress;
            progressBar.max = size;
        });

        launch.on('estimated', (time) => {
            let hours = Math.floor(time / 3600);
            let minutes = Math.floor((time - hours * 3600) / 60);
            let seconds = Math.floor(time - hours * 3600 - minutes * 60);
            console.log(`${hours}h ${minutes}m ${seconds}s`);
            if (Number.isFinite(time) && time > 0) { this.resteLib = true; infosDl({ reste: time }) }
        })

        launch.on('speed', (speed) => {
            console.log(`${(speed / 1067008).toFixed(2)} Mb/s`)
            if (Number.isFinite(speed)) infosDl({ vitesse: speed })
        })

        launch.on('patch', patch => {
            signe('installation de Fabric'); journal('installation de Fabric', true)
            console.log(patch);
            ipcRenderer.send('main-window-progress-load')
            etapeJeu('installation', 'Fabric')
            this.progression('Installation de Fabric…')
        });

        // Journal du jeu : gardé pour expliquer un plantage et pour l'envoyer à un admin
        let journalJeu = []
        let tailleJournal = 0

        launch.on('data', (e) => {
            if (!jeuDemarre) { journal('Minecraft démarre'); clearInterval(veille) }
            if (!jeuDemarre) { try { enregistrerEmpreintes() } catch { } }
            jeuDemarre = true
            if (!jeuEnRoute && /Sound engine started|OpenAL initialized|Connecting to |Created: [0-9]+x[0-9]+/.test(String(e))) jeuEnRoute = true
            progressBar.style.display = "none"
            if (configClient.launcher_config.closeLauncher == 'close-launcher') {
                ipcRenderer.send("main-window-hide")
            };
            new logger('Minecraft', '#36b030');
            ipcRenderer.send('main-window-progress-load')
            etapeJeu(jeuEnRoute ? 'termine' : 'lancement')
            this.progression(jeuEnRoute ? 'Minecraft est ouvert, bon jeu !' : 'Minecraft démarre…')
            document.body.classList.add('en-jeu')
            console.log(e);
            let ligne = String(e)
            journalJeu.push(ligne)
            tailleJournal += ligne.length
            while (tailleJournal > 3_000_000 && journalJeu.length > 1) tailleJournal -= journalJeu.shift().length
        })

        launch.on('close', () => {
            retirerEcoute()
            // (l'argument de « close » est toujours le texte « Minecraft closed » : le vrai code vient de ecouterSortieJava)
            const code = codeSortie
            clearInterval(veille); journal('jeu fermé (code ' + code + ')')
            ipcRenderer.send('anticheat-stop') // plus d'icône anti-triche : la partie est finie
            this.lancementEnCours = false
            // 5/12 : réglages du joueur gardés pour son prochain lancement (même sur un autre pack, même après une déconnexion)
            try { sauverReglagesJoueur(chemin, options.name, authenticator?.name) } catch (err) { console.error('réglages du joueur', err) }
            // Le jeu est fermé : on enregistre le journal, et s'il n'y a pas eu de vrai plantage, tout se ferme
            // (le launcher cherchera les mises à jour à sa prochaine ouverture).
            let sortieJeu = masquerSecrets(journalJeu.join(''))
            ecrireJournalJeu(chemin, sortieJeu)
            // 5/12 : un message seulement pour un VRAI plantage (rapport de plantage, erreur sûre). Quitter le jeu = rien.
            const plantage = plantageReel(code, sortieJeu, echapper(cheminWindows(chemin)), `${chemin}/instances/${options.name}`, debutJeu)
            if (!plantage && configClient.launcher_config.closeLauncher != 'close-none') {
                ipcRenderer.send('main-window-close')
                return
            }
            if (configClient.launcher_config.closeLauncher == 'close-launcher') {
                ipcRenderer.send("main-window-show")
            };
            ipcRenderer.send('main-window-progress-reset')
            infoStartingBOX.style.display = "none"
            playInstanceBTN.style.display = "flex"
            infoStarting.innerHTML = `Vérification`
            document.body.classList.remove('en-jeu')
            new logger(pkg.name, '#7289da');
            console.log('Close');

            let dossierWindows = echapper(cheminWindows(chemin))
            if (plantage) {
                new popup().openPopup({
                    title: 'Le jeu s\'est fermé',
                    content: `${plantage}<br><br><span style="opacity:.8">Détails pour un admin : ` +
                        `<b>${dossierWindows}\\dernier-lancement.txt</b></span>`,
                    color: 'red',
                    options: true
                })
            }
        });

        launch.on('error', err => {
            clearInterval(veille)
            if (!jeuDemarre) retirerEcoute()
            try { journal('ERREUR : ' + (err?.error || err?.message || JSON.stringify(err)).toString().slice(0, 400)) } catch { }
            this.lancementEnCours = false
            // Jeu déjà démarré (fermé par le joueur, etc.) : pas de message « vérifie ta connexion », juste le journal
            if (jeuDemarre) {
                journaliserErreur(chemin, 'après le démarrage du jeu : ' + messageErreur(err))
                return
            }
            ipcRenderer.send('anticheat-stop') // le jeu n'a pas démarré : plus d'icône anti-triche
            let popupError = new popup()
            // minecraft-java-core renvoie soit { error: '…' }, soit une vraie erreur Windows (err.message) :
            // avant, seul err.error était affiché, d'où le message « undefined ».
            let message = messageErreur(err)
            journaliserErreur(chemin, message)

            popupError.openPopup({
                title: 'Erreur',
                content: `${echapper(message)}<br><br>${conseilErreur(message, echapper(cheminWindows(chemin)))}`,
                color: 'red',
                options: true
            })

            if (configClient.launcher_config.closeLauncher == 'close-launcher') {
                ipcRenderer.send("main-window-show")
            };
            ipcRenderer.send('main-window-progress-reset')
            // 3.7.25 : la carte de progression reste, en rouge, avec Réessayer (le bouton Jouer revient avec Réessayer ou Fermer)
            erreurJeu(message, () => this.startGame())
            document.body.classList.remove('en-jeu')
            new logger(pkg.name, '#7289da');
            console.log(err);
        });
        return true
    }

    getdate(e) {
        let date = new Date(e)
        let year = date.getFullYear()
        let month = date.getMonth() + 1
        let day = date.getDate()
        let allMonth = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
        let court = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
        return { year: year, month: allMonth[month - 1], court: court[month - 1], day: day }
    }
}
export default Home;