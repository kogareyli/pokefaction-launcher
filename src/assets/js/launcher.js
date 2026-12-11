/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */
// import panel
import Login from './panels/login.js';
import Home from './panels/home.js';
import Settings from './panels/settings.js';
import Boutique from './panels/boutique.js';
import Avent from './panels/avent.js';
import Profil from './panels/profil.js';

// import modules
import { logger, config, changePanel, database, popup, setBackground, accountSelect, addAccount, pkg } from './utils.js';
import { initNoel } from './utils/noel.js';
import { initMusique } from './utils/musique.js';
import { initAvent } from './utils/avent.js';
import { initSons } from './utils/sons.js';
import { initRappels } from './utils/rappels.js';
import { initChiffres } from './utils/profil-joueur.js';
import { initAccueilNoel, poserFond } from './utils/accueil-noel.js';
import { memoireConseillee } from './utils/memoire-jeu.js';
const { AZauth, Microsoft, Mojang } = require('minecraft-java-core');

// libs
const { ipcRenderer } = require('electron');
const fs = require('fs');
const os = require('os');

/** Config lue par l'écran de démarrage (index.js) il y a moins d'une minute, une seule fois ; sinon null. */
function configDuDemarrage() {
    try {
        const t = localStorage.getItem('pf-config-demarrage')
        localStorage.removeItem('pf-config-demarrage')
        if (!t) return null
        const { quand, config: c } = JSON.parse(t)
        if (!c || typeof c !== 'object' || c.error || !(Date.now() - quand < 60000)) return null
        return Promise.resolve(c)
    } catch { return null }
}

class Launcher {
    async init() {
        this.initLog();
        console.log('Initializing Launcher...');
        this.shortcut()
        // 3.7.23 (v57-perf) : la config que l'écran de démarrage vient de lire (moins d'une minute) est reprise au lieu d'être
        // redemandée à GitHub ; sinon on la demande tout de suite, pendant que la fenêtre se prépare
        const configPrete = configDuDemarrage() || config.GetConfig().then(res => res).catch(err => err);
        await setBackground()
        poserFond(); // Noël 2026 : fond calculé sous Blender s'il est livré, sinon ciel provisoire (CSS)
        this.initFrame();
        this.initRail();
        this.config = await configPrete;
        if (await this.config.error) return this.errorConnect()
        this.db = new database();
        await this.initConfigClient();
        this.createPanels(Login, Home, Settings, Boutique, Avent, Profil);
        initNoel(); initMusique(); // 3.7.18 : musique de Noël (lecteur YouTube officiel) ; v51 : neige du 1er décembre au 6 janvier, rien le reste de l’année
        // Noël 2026 : calendrier de l'Avent, sons d'interface, rappels (notifications), niveau et argent en haut, accueil
        for (const f of [initAvent, initSons, initRappels, () => initChiffres(this.config), initAccueilNoel]) {
            try { f(); } catch (err) { console.error('[Noël]', err); }
        }
        this.startLauncher();
    }

    initLog() {
        document.addEventListener('keydown', e => {
            if (e.ctrlKey && e.shiftKey && e.keyCode == 73 || e.keyCode == 123) {
                ipcRenderer.send('main-window-dev-tools-close');
                ipcRenderer.send('main-window-dev-tools');
            }
        })
        new logger(pkg.name, '#7289da')
    }

    shortcut() {
        document.addEventListener('keydown', e => {
            if (e.ctrlKey && e.keyCode == 87) {
                ipcRenderer.send('main-window-close');
            }
        })
    }


    errorConnect() {
        // Noël 2026 (Eddy : « les erreurs expliquées en clair ») : avant, le titre était le code brut (« undefined »)
        const detail = this.config.error?.message || this.config.error?.code || '';
        new popup().openPopup({
            title: 'Le launcher n’arrive pas à joindre PokéFaction',
            content: 'Vérifie ta connexion internet (un antivirus ou un pare-feu peut aussi bloquer le launcher), puis relance-le.' +
                (detail ? `<br><span class="popup-detail">Détail : ${String(detail).replace(/[<>&]/g, '')}</span>` : ''),
            color: 'red',
            exit: true,
            options: true
        });
    }

    // Barre latérale : Accueil / Paramètres, et la tête du joueur ouvre ses comptes
    initRail() {
        document.querySelectorAll('.rail-btn[data-panel]').forEach(btn => {
            btn.addEventListener('click', () => changePanel(btn.dataset.panel));
        });
        document.querySelectorAll('[data-panel-haut]').forEach(btn => {
            btn.addEventListener('click', () => { if (document.body.dataset.panel !== 'login') changePanel(btn.dataset.panelHaut); });
        });
        document.querySelector('.rail-joueur').addEventListener('click', () => {
            changePanel('settings');
            document.querySelector('.nav-settings-btn#account')?.click();
        });
    }

    initFrame() {
        console.log('Initializing Frame...')
        const platform = os.platform() === 'darwin' ? "darwin" : "other";

        document.querySelector(`.${platform} .frame`).classList.toggle('hide')

        document.querySelector(`.${platform} .frame #minimize`).addEventListener('click', () => {
            ipcRenderer.send('main-window-minimize');
        });

        let maximized = false;
        let maximize = document.querySelector(`.${platform} .frame #maximize`);
        maximize.addEventListener('click', () => {
            if (maximized) ipcRenderer.send('main-window-maximize')
            else ipcRenderer.send('main-window-maximize');
            maximized = !maximized
            maximize.classList.toggle('icon-maximize')
            maximize.classList.toggle('icon-restore-down')
        });

        document.querySelector(`.${platform} .frame #close`).addEventListener('click', () => {
            ipcRenderer.send('main-window-close');
        })
    }

    async initConfigClient() {
        console.log('Initializing Config Client...')
        let configClient = await this.db.readData('configClient')

        if (!configClient) {
            await this.db.createData('configClient', {
                account_selected: null,
                instance_select: null,
                java_config: {
                    java_path: null,
                    // 3.7.23 : selon la mémoire du PC (avant : 4 et 6 Go pour tout le monde) ; « auto » jusqu'à ce que le joueur
                    // bouge la barre des Paramètres (voir utils/memoire-jeu.js)
                    java_memory: { ...memoireConseillee(os.totalmem() / 1024 ** 3), auto: true }
                },
                game_config: {
                    screen_size: {
                        width: 854,
                        height: 480
                    }
                },
                launcher_config: {
                    download_multi: 5,
                    theme: 'dark',
                    closeLauncher: 'close-launcher',
                    intelEnabledMac: true
                }
            })
        }
    }

    createPanels(...panels) {
        let panelsElem = document.querySelector('.panels')
        for (let panel of panels) {
            console.log(`Initializing ${panel.name} Panel...`);
            let div = document.createElement('div');
            div.classList.add('panel', panel.id)
            div.innerHTML = fs.readFileSync(`${__dirname}/panels/${panel.id}.html`, 'utf8');
            panelsElem.appendChild(div);
            new panel().init(this.config);
        }
    }

    async startLauncher() {
        let accounts = await this.db.readAllData('accounts')
        // « Rester connecté » décoché à la connexion : on repart sans compte au lancement suivant
        if (localStorage.getItem('pf-rester') === 'false' && accounts?.length) {
            for (let account of accounts) await this.db.deleteData('accounts', account.ID)
            accounts = []
            localStorage.removeItem('pf-rester')
        }
        let configClient = await this.db.readData('configClient')
        let account_selected = configClient ? configClient.account_selected : null
        let popupRefresh = new popup();

        if (accounts?.length) {
            for (let account of accounts) {
                let account_ID = account.ID
                if (account.error) {
                    await this.db.deleteData('accounts', account_ID)
                    continue
                }
                // Comptes PokéFaction : un compte sans session PokéFaction (ex. ancien compte « pseudo seul »)
                // n'est plus accepté par le serveur → on le retire, le joueur se reconnecte.
                if (this.config.auth === 'pokefaction' && !account.pokefaction?.session) {
                    console.log(`[Account] ${account.name}: pas de compte PokéFaction, retiré`);
                    await this.db.deleteData('accounts', account_ID)
                    if (account_ID == account_selected) {
                        configClient.account_selected = null
                        await this.db.updateData('configClient', configClient)
                    }
                    continue
                }
                if (account.meta.type === 'Xbox') {
                    console.log(`Account Type: ${account.meta.type} | Username: ${account.name}`);

                    let refresh_accounts;
                    try {
                        refresh_accounts = await new Microsoft(this.config.client_id).refresh(account);
                    } catch (err) {
                        refresh_accounts = { error: true, errorMessage: err?.message || String(err) };
                    }

                    if (!refresh_accounts || refresh_accounts.error) {
                        // Microsoft n'a pas répondu (coupure réseau, serveur lent…) : on GARDE le compte.
                        // Le serveur PokéFaction vérifie le compte PokéFaction (ticket), pas le jeton Microsoft :
                        // le joueur peut jouer quand même, et le jeton sera rafraîchi au prochain démarrage.
                        console.error(`[Account] ${account.name}: rafraîchissement Microsoft raté, compte gardé : ${refresh_accounts?.errorMessage || refresh_accounts?.message || 'inconnu'}`);
                        await addAccount(account)
                        if (account_ID == account_selected) accountSelect(account)
                        continue;
                    }

                    refresh_accounts.ID = account_ID
                    refresh_accounts.pokefaction = account.pokefaction
                    await this.db.updateData('accounts', refresh_accounts, account_ID)
                    await addAccount(refresh_accounts)
                    if (account_ID == account_selected) accountSelect(refresh_accounts)
                } else if (account.meta.type == 'AZauth') {
                    console.log(`Account Type: ${account.meta.type} | Username: ${account.name}`);
                    let refresh_accounts = await new AZauth(this.config.online).verify(account);

                    if (refresh_accounts.error) {
                        this.db.deleteData('accounts', account_ID)
                        if (account_ID == account_selected) {
                            configClient.account_selected = null
                            this.db.updateData('configClient', configClient)
                        }
                        console.error(`[Account] ${account.name}: ${refresh_accounts.message}`);
                        continue;
                    }

                    refresh_accounts.ID = account_ID
                    this.db.updateData('accounts', refresh_accounts, account_ID)
                    await addAccount(refresh_accounts)
                    if (account_ID == account_selected) accountSelect(refresh_accounts)
                } else if (account.meta.type == 'Mojang') {
                    console.log(`Account Type: ${account.meta.type} | Username: ${account.name}`);
                    if (account.meta.online == false) {
                        let refresh_accounts = await Mojang.login(account.name);

                        refresh_accounts.ID = account_ID
                        refresh_accounts.pokefaction = account.pokefaction
                        await addAccount(refresh_accounts)
                        await this.db.updateData('accounts', refresh_accounts, account_ID)
                        if (account_ID == account_selected) accountSelect(refresh_accounts)
                        continue;
                    }

                    let refresh_accounts = await Mojang.refresh(account);

                    if (refresh_accounts.error) {
                        this.db.deleteData('accounts', account_ID)
                        if (account_ID == account_selected) {
                            configClient.account_selected = null
                            this.db.updateData('configClient', configClient)
                        }
                        console.error(`[Account] ${account.name}: ${refresh_accounts.errorMessage}`);
                        continue;
                    }

                    refresh_accounts.ID = account_ID
                    this.db.updateData('accounts', refresh_accounts, account_ID)
                    await addAccount(refresh_accounts)
                    if (account_ID == account_selected) accountSelect(refresh_accounts)
                } else {
                    console.error(`[Account] ${account.name}: Account Type Not Found`);
                    this.db.deleteData('accounts', account_ID)
                    if (account_ID == account_selected) {
                        configClient.account_selected = null
                        this.db.updateData('configClient', configClient)
                    }
                }
            }

            accounts = await this.db.readAllData('accounts')
            configClient = await this.db.readData('configClient')
            account_selected = configClient ? configClient.account_selected : null

            // (corrigé : on vérifie d'abord qu'il reste un compte, sinon accounts[0] plantait)
            if (!accounts.length) {
                configClient.account_selected = null
                await this.db.updateData('configClient', configClient);
                popupRefresh.closePopup()
                return changePanel("login");
            }

            if (!account_selected || !accounts.find(a => a.ID == account_selected)) {
                configClient.account_selected = accounts[0].ID
                await this.db.updateData('configClient', configClient)
                accountSelect(accounts[0])
            }

            popupRefresh.closePopup()
            changePanel("home");
        } else {
            popupRefresh.closePopup()
            changePanel('login');
        }
    }
}

new Launcher().init();
