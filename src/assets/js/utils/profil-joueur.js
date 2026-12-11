/**
 * Noël 2026 : le profil du joueur connecté, lu sur le serveur des comptes (pf_mon_profil : ce que le serveur Minecraft envoie toutes
 * les 5 minutes pendant qu'il joue, voir ProfilsEnLigne.java du mod). Sert à la barre du haut (niveau, argent), à la page Profil et
 * aux rappels (notifications). Rien n'est inventé : sans profil (jamais joué), on n'affiche pas de chiffres.
 * Champs : grade, gradeCouleur, faction, heures, arenes, arenesTotal, prochaineArene, argent, limite (niveau max des Pokémon),
 * captures, shiny, missions, especes, equipe [{ nom, dex, niveau, shiny }], vuLe.
 */
import { database } from '../utils.js';
import { PokeFactionAPI } from './pokefaction-api.js';
const { ipcRenderer } = require('electron');

let dernier = null; // { pour, quand, r }
let enCours = null;

export async function compteActuel() {
    const db = new database();
    const configClient = await db.readData('configClient');
    const compte = configClient?.account_selected != null ? await db.readData('accounts', configClient.account_selected) : null;
    return { configClient, compte };
}

/** Le profil du compte connecté ({ pseudo, donnees } ou { aucun }) ; null si pas de compte ou pas de réponse. */
export async function profilJoueur(config, forcer = false) {
    const { compte } = await compteActuel();
    if (!compte?.pokefaction?.session) return null;
    if (!forcer && dernier && dernier.pour === compte.name && Date.now() - dernier.quand < 2 * 60000) return dernier.r;
    if (enCours) return enCours;
    enCours = (async () => {
        try {
            const r = await new PokeFactionAPI(config.pokefaction_api).rpc('pf_mon_profil', { p_session: compte.pokefaction.session });
            dernier = { pour: compte.name, quand: Date.now(), r };
            if (r?.donnees) {
                const d = r.donnees;
                // pour les rappels du soir (processus principal) : seulement des chiffres réels
                ipcRenderer.send('notif-profil', { pseudo: r.pseudo || compte.name, arenes: d.arenes, arenesTotal: d.arenesTotal, prochaineArene: d.prochaineArene || '',
                    especes: d.especes, limite: d.limite, argent: d.argent, missions: d.missions });
            }
            document.dispatchEvent(new CustomEvent('pf-profil', { detail: r }));
            return r;
        } catch (err) {
            console.warn('[Profil]', err?.message || err);
            return null;
        } finally { enCours = null; }
    })();
    return enCours;
}

export const nombre = n => Number(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ');

/** Barre du haut : niveau (à gauche) et argent, seulement si le serveur a déjà envoyé un profil. */
export function afficherChiffres(r) {
    const zone = document.querySelector('.tb-chiffres');
    if (!zone) return;
    const d = r?.donnees;
    if (!d) { zone.hidden = true; return; }
    zone.hidden = false;
    const niv = zone.querySelector('.tb-niveau b'), argent = zone.querySelector('.tb-argent b'), badges = zone.querySelector('.tb-badges b');
    if (niv) niv.textContent = d.limite > 0 ? d.limite : '–';
    if (badges) badges.textContent = `${d.arenes ?? 0}/${d.arenesTotal || 8}`;
    if (argent) argent.textContent = `${nombre(d.argent)} $`;
}

export function initChiffres(config) {
    document.addEventListener('pf-profil', e => afficherChiffres(e.detail));
    // (réponse en cache comprise : profilJoueur ne prévient par « pf-profil » que pour une vraie lecture)
    const lire = () => { if (document.body.dataset.panel !== 'login') profilJoueur(config).then(afficherChiffres).catch(() => { }); };
    setTimeout(lire, 1500);
    setInterval(lire, 5 * 60000);
    // après une connexion ou un changement de compte : le profil du nouveau compte
    let pour = null;
    setInterval(async () => {
        const { compte } = await compteActuel().catch(() => ({}));
        if (compte?.name && compte.name !== pour) { if (pour) afficherChiffres(null); pour = compte.name; lire(); }
    }, 3000);
}
