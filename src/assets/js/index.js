/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */

const { ipcRenderer, shell } = require('electron');
const pkg = require('../package.json');
const os = require('os');
import { config, database, enMaintenance, texteMaintenance } from './utils.js';
import { estNoel, neigeActive, Neige } from './utils/noel.js';
import { neigerLogos } from './utils/neige-logo.js';
const nodeFetch = require("node-fetch");


class Splash {
    constructor() {
        this.splash = document.querySelector(".splash");
        this.splashMessage = document.querySelector(".splash-message");
        this.splashAuthor = document.querySelector(".splash-author");
        this.message = document.querySelector(".message");
        this.progress = document.querySelector(".progress");
        this.carte = document.querySelector(".splash-bas"); // 3.7.25 : carte de progression façon Minecraft
        document.addEventListener('DOMContentLoaded', async () => {
            let databaseLauncher = new database();
            let configClient = await databaseLauncher.readData('configClient');
            let theme = "dark" // 3.0.3 : toujours sombre
            let isDarkTheme = await ipcRenderer.invoke('is-dark-theme', theme).then(res => res)
            document.body.className = isDarkTheme ? 'dark global' : 'light global';
            this.noel = estNoel();
            if (this.noel) { // Noël 2026 : neige qui tombe et neige posée sur le logo (coupable comme dans le launcher)
                document.body.classList.add('noel');
                document.body.classList.toggle('sans-neige', !neigeActive());
                try { new Neige(document.querySelector('.neige-splash'), () => true, { densite: 1.4 }).relancer(); } catch (e) { console.error(e); }
            }
            if (process.platform == 'win32') ipcRenderer.send('update-window-progress-load')
            this.startAnimation()
        });
    }

    async startAnimation() {
        let splashes = [
            { "message": "Prêt à capturer ?", "author": "PokéFaction" },
            { "message": "Ta faction t'attend.", "author": "PokéFaction" },
            { "message": "Un Pokémon sauvage apparaît !", "author": "PokéFaction" },
            { "message": "Bonne chasse, dresseur !", "author": "PokéFaction" }
        ];
        if (this.noel) splashes = [
            { "message": "Joyeux Noël, dresseur !", "author": "PokéFaction" },
            { "message": "Il neige sur PokéFaction !", "author": "PokéFaction" },
            { "message": "Ta case de l'Avent t'attend !", "author": "PokéFaction" },
            { "message": "Bonnes fêtes ! Ta faction t'attend.", "author": "PokéFaction" }
        ];
        let splash = splashes[Math.floor(Math.random() * splashes.length)];
        this.splashMessage.textContent = splash.message;
        this.splashAuthor.children[0].textContent = "@" + splash.author;
        document.querySelector(".splash-version").textContent = `v${pkg.versionAffichee || pkg.version}`; // 30/11 (Eddy) : les joueurs voient 1.0
        // 3.7.23 (v57-perf, Eddy : « que le launcher soit plus rapide ») : avant, la recherche de mise à jour attendait la fin
        // de l'animation (1,6 s pour rien) puis la config était demandée ensuite. Maintenant les deux partent tout de suite,
        // pendant l'animation ; la grande fenêtre s'ouvre seulement quand l'animation est finie (pas de clignotement).
        this.configPrete = config.GetConfig();
        this.configQuand = Date.now();
        this.configPrete.catch(() => {}); // erreur traitée dans maintenanceCheck
        this.animationFinie = (async () => {
            await sleep(100);
            document.querySelector("#splash").style.display = "flex";
            await sleep(150);
            this.splash.classList.add("opacity");
            if (this.noel) setTimeout(() => neigerLogos(document), 500); // une fois le logo posé (sa taille finale)
            await sleep(650);
            this.splashMessage.classList.add("opacity");
            this.splashAuthor.classList.add("opacity");
            this.message.classList.add("opacity");
            await sleep(700);
        })();
        this.checkUpdate();
    }

    // Ne reste jamais bloqué : sans nouvelle de la mise à jour, le launcher démarre quand même
    // (le modpack est synchronisé par le launcher lui-même, la mise à jour du launcher peut attendre).
    async checkUpdate() {
        this.etat('recherche', 'Recherche de mise à jour');
        this.setStatus('On regarde s\'il y a une nouvelle version…');
        this.veille(20000, 'Pas de réponse du serveur de mises à jour');

        ipcRenderer.invoke('update-app').then().catch(err => {
            console.error(err);
            return this.continuer();
        });

        ipcRenderer.on('updateAvailable', (event, version) => {
            this.etat('telechargement', 'Mise à jour trouvée !'); // 30/11 : plus de numéro affiché
            this.setStatus('Le téléchargement commence…');
            if (os.platform() == 'win32') {
                this.toggleProgress();
                this.veille(45000, 'Téléchargement de la mise à jour trop lent');
                ipcRenderer.send('start-update');
            }
            else { clearTimeout(this.minuteur); return this.dowloadUpdate(); }
        })

        ipcRenderer.on('maj-bloquee', async (event, version) => {
            this.etat('telechargement', 'Téléchargement de l\'installeur');
            this.setStatus("La mise à jour automatique est bloquée sur ce PC.");
            if (!this.progress.classList.contains('show')) this.toggleProgress();
            this.veille(90000, "Téléchargement de l'installeur trop lent");
            const r = await ipcRenderer.invoke('maj-manuelle', version).catch(e => ({ ok: false, raison: String(e) }));
            if (this.suite) return;
            if (r.ok) {
                clearTimeout(this.minuteur);
                this.etat('installation', 'Installeur ouvert : laisse-le faire');
                this.setStatus('Le launcher se ferme et se rouvrira à jour.');
                return;
            }
            clearTimeout(this.minuteur);
            this.etat('erreur', 'Mise à jour bloquée sur ce PC');
            this.setStatus('Antivirus ? Tu joues avec la version actuelle.');
            setTimeout(() => this.continuer(), 2500);
        })

        ipcRenderer.on('error', (event, err) => {
            if (err) console.error(err);
            return this.continuer();
        })

        ipcRenderer.on('download-progress', (event, progress) => {
            ipcRenderer.send('update-window-progress', { progress: progress.transferred, size: progress.total })
            this.setProgress(progress.transferred, progress.total);
            this.etat('telechargement', 'Téléchargement de la mise à jour');
            this.setStatus('Ne ferme pas cette fenêtre.');
            this.infos(progress);
            // Tant que ça avance, on laisse faire (45 s sans progrès = abandon)
            this.veille(45000, 'Téléchargement de la mise à jour bloqué');
        })

        ipcRenderer.on('update-downloaded', () => {
            this.etat('installation', 'Installation de la mise à jour');
            this.setStatus('Le launcher va redémarrer tout seul.');
            this.setProgress(1, 1);
            // Si l'installeur ne se lance pas (antivirus), on ne laisse pas le joueur bloqué
            this.veille(25000, "L'installation ne s'est pas lancée");
        })

        ipcRenderer.on('update-not-available', () => {
            this.continuer();
        })
    }

    // Minuteur de secours : relancé à chaque nouvelle étape, il fait démarrer le launcher s'il expire
    veille(ms, raison) {
        clearTimeout(this.minuteur);
        this.minuteur = setTimeout(() => {
            console.error(raison);
            ipcRenderer.send('maj-abandon');
            this.etat('erreur', raison);
            this.setStatus('Tu joues avec la version actuelle, elle se mettra à jour plus tard.');
            setTimeout(() => this.continuer(), 2500);
        }, ms);
    }

    continuer() {
        clearTimeout(this.minuteur);
        if (this.suite) return;
        this.suite = true;
        this.maintenanceCheck();
    }

    getLatestReleaseForOS(os, preferredFormat, asset) {
        return asset.filter(asset => {
            const name = asset.name.toLowerCase();
            const isOSMatch = name.includes(os);
            const isFormatMatch = name.endsWith(preferredFormat);
            return isOSMatch && isFormatMatch;
        }).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
    }

    async dowloadUpdate() {
        const repoURL = pkg.repository.url.replace("git+", "").replace(".git", "").replace("https://github.com/", "").split("/");
        const githubAPI = await nodeFetch('https://api.github.com').then(res => res.json()).catch(err => err);

        const githubAPIRepoURL = githubAPI.repository_url.replace("{owner}", repoURL[0]).replace("{repo}", repoURL[1]);
        const githubAPIRepo = await nodeFetch(githubAPIRepoURL).then(res => res.json()).catch(err => err);

        const releases_url = await nodeFetch(githubAPIRepo.releases_url.replace("{/id}", '')).then(res => res.json()).catch(err => err);
        const latestRelease = releases_url[0].assets;
        let latest;

        if (os.platform() == 'darwin') latest = this.getLatestReleaseForOS('mac', '.dmg', latestRelease);
        else if (os == 'linux') latest = this.getLatestReleaseForOS('linux', '.appimage', latestRelease);


        this.setStatus(`Mise à jour disponible !<br><div class="download-update">Télécharger</div>`);
        document.querySelector(".download-update").addEventListener("click", () => {
            shell.openExternal(latest.browser_download_url);
            return this.shutdown("Téléchargement en cours...");
        });
    }


    async maintenanceCheck() {
        // la première fois : la config demandée au début de l'animation ; ensuite (attente de fin de maintenance) : une neuve
        const demande = (this.configPrete && Date.now() - this.configQuand < 30000) ? this.configPrete : config.GetConfig();
        this.configPrete = null;
        demande.then(async res => {
            await this.animationFinie;
            if (enMaintenance(res)) {
                this.etat('recherche', 'Serveur en maintenance');
                this.setStatus(`${texteMaintenance(res)}<br><span class="detail">Le launcher s'ouvrira tout seul dès que c'est fini.</span>`);
                clearTimeout(this.attenteMaintenance);
                this.attenteMaintenance = setTimeout(() => this.maintenanceCheck(), 20000);
                return;
            }
            this.startLauncher(res);
        }).catch(e => {
            console.error(e);
            this.etat('erreur', 'Pas de connexion internet');
            return this.shutdown("Vérifie ta connexion internet.", () => { this.etat('recherche', 'Connexion…'); this.setStatus('On réessaie…'); this.maintenanceCheck(); });
        })
    }

    startLauncher(res) {
        this.etat('demarrage', 'Démarrage du launcher');
        this.setStatus('À tout de suite !');
        // la grande fenêtre reprend cette config au lieu de la redemander (voir launcher.js, configDuDemarrage)
        try { localStorage.setItem('pf-config-demarrage', JSON.stringify({ quand: Date.now(), config: res })) } catch { /* pas grave */ }
        ipcRenderer.send('main-window-open');
        ipcRenderer.send('update-window-close');
    }

    // 3.7.25 : avec « reessayer », un bouton Réessayer arrête le compte à rebours et relance l'étape
    shutdown(text, reessayer = null) {
        this.setStatus(`${text}<br><span class="detail">Fermeture dans 5 s</span>`);
        let i = 4;
        clearInterval(this.arret);
        this.arret = setInterval(() => {
            this.setStatus(`${text}<br><span class="detail">Fermeture dans ${i--} s</span>`);
            if (i < 0) ipcRenderer.send('update-window-close');
        }, 1000);
        const bouton = document.querySelector('.pj-reessayer');
        if (reessayer && bouton) {
            this.carte?.classList.add('avec-reessayer');
            bouton.onclick = () => { clearInterval(this.arret); this.carte?.classList.remove('avec-reessayer'); reessayer(); };
        }
    }

    // 3.7.25 : étape de la carte (recherche | telechargement | installation | demarrage | erreur), titre et objet de la case
    etat(nom, titre) {
        if (!this.carte) return;
        if (this.carte.dataset.etat !== nom) {
            this.carte.dataset.etat = nom;
            const objet = { telechargement: 'noel/mc/cadeau-or.png', installation: 'noel/mc/cadeau-vert.png', demarrage: 'noel/mc/sapin.png' }[nom] || 'icon/icon.png';
            const img = this.carte.querySelector('.pj-objet');
            if (img && !img.src.endsWith(objet)) img.src = `assets/images/${objet}`;
            if (nom !== 'telechargement') this.infos(null);
        }
        this.carte.querySelector('.pj-etape').textContent = titre;
    }

    // Quantité, vitesse et temps restant (objet « progress » d'electron-updater) ; null efface
    infos(p) {
        const q = this.carte?.querySelector('.pj-quantite'), v = this.carte?.querySelector('.pj-vitesse'), r = this.carte?.querySelector('.pj-reste');
        if (!q) return;
        const nombre = (n, max = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: max });
        if (!p) { q.textContent = v.textContent = r.textContent = ''; return; }
        q.textContent = p.total > 0 ? `${nombre(p.transferred / 1048576)} / ${nombre(p.total / 1048576)} Mo` : '';
        v.textContent = p.bytesPerSecond > 0 ? `${nombre(p.bytesPerSecond / 1048576)} Mo/s` : '';
        const reste = p.bytesPerSecond > 0 && p.total > p.transferred ? Math.round((p.total - p.transferred) / p.bytesPerSecond) : 0;
        r.textContent = !reste ? '' : reste < 60 ? `encore ${reste} s` : `encore ${Math.floor(reste / 60)} min ${reste % 60 ? `${reste % 60} s` : ''}`.trim();
    }

    setStatus(text) {
        this.message.innerHTML = text;
    }

    toggleProgress() {
        if (this.progress.classList.toggle("show")) this.setProgress(0, 1);
    }

    setProgress(value, max) {
        this.progress.value = value;
        this.progress.max = max;
        // 3.7.25 : la barre en blocs (la balise progress reste, cachée) et le pourcentage de la carte
        const p = max > 0 ? Math.max(0, Math.min(100, value / max * 100)) : 0;
        this.carte?.style.setProperty('--p', `${p}%`);
        const pc = this.carte?.querySelector('.pj-pourcent');
        if (pc) pc.textContent = max > 1 || value > 0 ? `${Math.floor(p)} %` : '';
    }
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.keyCode == 73 || e.keyCode == 123) {
        ipcRenderer.send("update-window-dev-tools");
    }
})
new Splash();