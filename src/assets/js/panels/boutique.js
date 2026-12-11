/**
 * Noël 2026 (Eddy : « la boutique détaillée, plein de nouveautés comme l'image, vraiment j'adore ») : page Boutique du launcher.
 * Les offres et textes sont ceux du site (utils/boutique-donnees.js) ; les prix et promotions du moment sont lus sur le serveur des
 * comptes (pf_boutique_offres, lecture seule, comme le site) : une offre retirée de la vente disparaît, une promo s'affiche.
 * Acheter = ouvrir la page de l'offre sur le site (le paiement n'a jamais lieu dans le launcher).
 */
import { PokeFactionAPI } from '../utils/pokefaction-api.js';
import { SITE, offres, monnaie, apparencesArmure, avantages, avantagesNote, euros, nombre } from '../utils/boutique-donnees.js';
const { shell } = require('electron');

const IMG = 'assets/images/boutique/';
const echapper = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PASTILLES = { populaire: 'Populaire', noel: 'Noël', nouveau: 'Nouveau' };
const CLE_VUE = 'pf-boutique-vue';
const VERSION_OFFRES = 'noel-2026';

export default class Boutique {
    static id = 'boutique';

    async init(config) {
        this.config = config;
        this.prix = new Map(); // id → { prix, base, pourcent, promo_nom, promo_fin } (en euros)
        this.dessiner();
        this.onglets();
        document.querySelector('.page-boutique')?.addEventListener('click', e => {
            const b = e.target.closest('[data-lien]');
            if (b) this.ouvrir(b.dataset.lien);
        });
        const panneau = document.querySelector('.panel.boutique');
        if (panneau) new MutationObserver(() => {
            if (!panneau.classList.contains('active')) return;
            try { localStorage.setItem(CLE_VUE, VERSION_OFFRES); } catch (e) { }
            document.querySelectorAll('.boutique-pastille').forEach(p => p.hidden = true);
            this.prixDuMoment();
        }).observe(panneau, { attributes: true, attributeFilter: ['class'] });
        // pastille « Nouveau » sur le bouton Boutique tant que la boutique de Noël n'a pas été ouverte
        let vue = false;
        try { vue = localStorage.getItem(CLE_VUE) === VERSION_OFFRES; } catch (e) { }
        document.querySelectorAll('[data-panel="boutique"], .hn-action[data-aller="boutique"]').forEach(b => {
            if (vue || b.querySelector('.boutique-pastille')) return;
            const p = document.createElement('i');
            p.className = 'tb-pastille boutique-pastille';
            p.textContent = 'Nouveau';
            b.appendChild(p);
        });
        this.prixDuMoment();
    }

    ouvrir(chemin) {
        const url = chemin.startsWith('https://') ? chemin : SITE + chemin;
        if (new URL(url).protocol === 'https:') shell.openExternal(url);
    }

    onglets() {
        const boutons = document.querySelectorAll('.pb-onglet');
        boutons.forEach(b => b.addEventListener('click', () => {
            boutons.forEach(x => x.classList.toggle('actif', x === b));
            const r = b.dataset.rayon;
            document.querySelectorAll('.page-boutique [data-rayon]:not(.pb-onglet)').forEach(s => { s.hidden = r !== 'tout' && s.dataset.rayon !== r; });
            document.querySelector('.pb-defile')?.scrollTo({ top: 0 });
        }));
    }

    /** Prix affiché d'une offre (celui du serveur s'il a répondu). */
    prixDe(o) {
        const p = this.prix.get(o.id);
        if (!p) return `<b class="pb-prix">${euros(o.prix)}</b>`;
        return `<b class="pb-prix">${p.pourcent ? `<s>${euros(p.base)}</s>` : ''}${euros(p.prix)}</b>`;
    }

    pastilles(o) {
        const p = this.prix.get(o.id);
        const l = (o.pastilles || []).map(x => `<i class="pb-pastille pb-${x}">${PASTILLES[x]}</i>`);
        if (p?.pourcent) l.unshift(`<i class="pb-pastille pb-promo">Promo −${p.pourcent} %</i>`);
        return l.length ? `<div class="pb-pastilles">${l.join('')}</div>` : '';
    }

    visible(o) {
        return !this.prixRecus || this.prix.has(o.id);
    }

    dessiner() {
        const passe = offres.find(o => o.id === 'passe_premium');
        const vedette = document.querySelector('.pb-vedette');
        if (vedette && passe) {
            vedette.hidden = !this.visible(passe);
            vedette.innerHTML = `
                <div class="pb-vedette-images" aria-hidden="true">
                    <img class="pb-v1" src="assets/images/noel/present-a-cube.webp" alt="">
                    <img class="pb-v2" src="assets/images/noel/present-b-round.webp" alt="">
                    <img class="pb-v3" src="assets/images/noel/candy-cane-red.webp" alt="">
                </div>
                <div class="pb-vedette-texte">
                    ${this.pastilles(passe)}
                    <h2>${echapper(passe.nom)}</h2>
                    <p>${echapper(passe.phrase)}</p>
                    <ul>${passe.puces.map(p => `<li>${echapper(p)}</li>`).join('')}</ul>
                    <div class="pb-achat">${this.prixDe(passe)}<button class="bouton-or" data-lien="/boutique/${passe.adresse}">Voir sur le site</button></div>
                </div>`;
        }

        const grades = document.querySelector('.pb-grades');
        if (grades) grades.innerHTML = offres.filter(o => o.categorie === 'grade' && this.visible(o)).map(o => `
            <article class="pb-carte pb-grade" style="--teinte:${o.couleur}">
                ${this.pastilles(o)}
                <div class="pb-badge"><img src="${IMG}${o.badge}" alt="Badge ${echapper(o.nom)}"></div>
                <h3>${echapper(o.nom)}</h3>
                <p class="pb-phrase">${echapper(o.phrase)}</p>
                <ul>${o.puces.map(p => `<li>${echapper(p)}</li>`).join('')}</ul>
                <div class="pb-achat">${this.prixDe(o)}<button class="bouton-clair" data-lien="/boutique/${o.adresse}">Voir sur le site</button></div>
            </article>`).join('');

        const monnaieTxt = document.querySelector('.pb-monnaie');
        if (monnaieTxt) monnaieTxt.textContent = monnaie.explication;
        const ecailles = document.querySelector('.pb-ecailles');
        if (ecailles) ecailles.innerHTML = offres.filter(o => o.categorie === 'ecailles' && this.visible(o)).map(o => `
            <article class="pb-carte pb-pack">
                ${this.pastilles(o)}
                <img class="pb-pack-img" src="${IMG}${o.image}" alt="">
                <h3>${echapper(o.nom)}</h3>
                <p class="pb-phrase">${echapper(o.phrase)}</p>
                <div class="pb-achat">${this.prixDe(o)}<button class="bouton-clair" data-lien="/boutique#ecailles">Voir sur le site</button></div>
            </article>`).join('');

        const app = document.querySelector('.pb-apparences');
        if (app) app.innerHTML = apparencesArmure.map(a => `
            <div class="pb-objet"><img src="${IMG}${a.icone}" alt=""><span>${echapper(a.nom)}</span><b>${nombre(a.prix)} Écailles</b></div>`).join('');
        const av = document.querySelector('.pb-avantages');
        if (av) av.innerHTML = avantages.map(a => `
            <div class="pb-objet pb-avantage"><img src="${IMG}${a.icone}" alt=""><span><b>${echapper(a.titre)}</b>${echapper(a.texte)}</span></div>`).join('');
        const note = document.querySelector('.pb-note');
        if (note) note.textContent = avantagesNote;
    }

    /** Prix et promotions du moment (comme le site). Sans réponse : les prix écrits restent. */
    async prixDuMoment() {
        if (this.lecture || (this.prixQuand && Date.now() - this.prixQuand < 5 * 60000)) return;
        this.lecture = true;
        try {
            const r = await new PokeFactionAPI(this.config.pokefaction_api).rpc('pf_boutique_offres', { p_code: null });
            const liste = Array.isArray(r?.offres) ? r.offres : null;
            if (!liste || !liste.length) return;
            this.prix = new Map(liste.filter(o => o && typeof o.id === 'string' && Number.isFinite(o.prix)).map(o => [o.id, {
                prix: o.prix / 100, base: (o.prix_base ?? o.prix) / 100, pourcent: o.pourcent || 0, promo_nom: o.promo_nom || '', promo_fin: o.promo_fin || ''
            }]));
            this.prixRecus = true;
            this.prixQuand = Date.now();
            this.dessiner();
            const promos = liste.filter(o => o.pourcent && !o.par_code).sort((a, b) => b.pourcent - a.pourcent);
            const bandeau = document.querySelector('.pb-bandeau-promo');
            if (bandeau) {
                bandeau.hidden = !promos.length;
                if (promos.length) {
                    const fin = promos[0].promo_fin ? ` jusqu’au ${new Date(promos[0].promo_fin).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })}` : '';
                    bandeau.textContent = `Promo en cours${promos[0].promo_nom ? ' : ' + promos[0].promo_nom : ''}${fin}. ` + promos.slice(0, 3).map(o => `${o.nom} −${o.pourcent} %`).join(', ');
                }
            }
        } catch (err) {
            console.warn('[Boutique] prix du moment indisponibles, prix du site gardés :', err?.message || err);
        } finally { this.lecture = false; }
    }
}
