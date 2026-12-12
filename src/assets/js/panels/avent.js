/**
 * Noël 2026 : page « Calendrier de l'Avent » (barre du haut, carte de l'accueil, bouton Calendrier de la barre de jeu).
 * Montre les 24 cases selon la date de Paris (passées, celle du jour, à venir) et mène au jeu, où le vrai calendrier s'ouvre
 * (/avent). Aucune récompense affichée : le launcher ne les connaît pas (elles sont dans la config du serveur) et c'est la surprise.
 */
import { changePanel } from '../utils.js';
import { etatAvent, dateLisible, marquerVu, majPastilles, RATTRAPAGE } from '../utils/avent.js';

const CADEAUX = ['cadeau-rouge', 'cadeau-vert', 'cadeau-blanc', 'cadeau-or']; // 3.7.25 : cadeaux carrés façon Minecraft (images/noel/mc)

export default class Avent {
    static id = 'avent';

    async init() {
        this.grille = document.querySelector('.pa-grille');
        this.compte = document.querySelector('.pa-compte');
        document.querySelector('.pa-jouer')?.addEventListener('click', () => this.jouer());
        this.grille?.addEventListener('click', e => { if (e.target.closest('.pa-case.aujourdhui')) this.jouer(); });
        // chaque bouton « Calendrier » ou « Ouvrir » de l'accueil mène ici
        document.addEventListener('click', e => {
            const b = e.target.closest('[data-aller]');
            if (b) changePanel(b.dataset.aller);
        });
        const panneau = document.querySelector('.panel.avent');
        if (panneau) new MutationObserver(() => { if (panneau.classList.contains('active')) { this.dessiner(); marquerVu(); } })
            .observe(panneau, { attributes: true, attributeFilter: ['class'] });
        this.dessiner();
    }

    jouer() {
        marquerVu();
        changePanel('home');
        setTimeout(() => document.querySelector('.play-btn')?.click(), 150);
    }

    dessiner() {
        if (!this.grille) return;
        const e = etatAvent();
        const jour = e.etat === 'case' ? e.jour : e.etat === 'fini' ? 25 : 0;
        if (e.etat === 'case') this.compte.textContent = e.avantNoel === 1 ? 'Demain, c’est Noël !' : `Encore ${e.avantNoel} jours avant Noël`;
        else if (e.etat === 'fini') this.compte.textContent = 'Joyeux Noël ! Le calendrier est fini, à l’année prochaine.';
        else this.compte.textContent = 'La première case s’ouvre le 1er décembre.';
        const cases = [];
        for (let n = 1; n <= 24; n++) {
            let classe = 'a-venir', detail = n - jour === 1 ? 'demain' : `dans ${n - jour} jours`;
            if (jour === 0) detail = dateLisible(n);
            if (n === jour) { classe = 'aujourdhui'; detail = 'Aujourd’hui'; }
            else if (n < jour) {
                const rattrapable = n <= RATTRAPAGE && e.etat === 'case';
                classe = rattrapable ? 'passee rattrapable' : 'passee';
                detail = rattrapable ? 'Se rattrape' : 'Passée';
            }
            const image = n === jour ? `<img src="assets/images/noel/mc/${CADEAUX[n % CADEAUX.length]}.png" alt="">` : '';
            cases.push(`<div class="pa-case ${classe}" role="listitem" title="${dateLisible(n)} : ${detail}">${image}<b>${n}</b><span>${detail}</span></div>`);
        }
        this.grille.innerHTML = cases.join('');
        majPastilles();
    }
}
