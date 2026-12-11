/**
 * Noël 2026 (Eddy : « mets des VFX SFX d'internet pour le menu ») : petits sons d'interface, doux et courts.
 * Sons : « Interface Sounds » de Kenney, licence CC0 (assets/sons/LICENCE-SONS.txt).
 * Activés par défaut, coupables dans Paramètres > Launcher (« Sons du launcher »). Jamais pendant une partie.
 * Le survol ne sonne que sur les gros boutons (pages, Jouer, cartes), au plus un toutes les 90 ms.
 */
const CLE = 'pf-sons';
const VOLUMES = { survol: .10, clic: .22, page: .2, jouer: .32, ouvrir: .22, cadeau: .26 };
const sons = {};
let dernierSurvol = 0;

export function sonsActifs() {
    try { return localStorage.getItem(CLE) !== 'non'; } catch (e) { return true; }
}

export function choisirSons(oui) {
    try { localStorage.setItem(CLE, oui ? 'oui' : 'non'); } catch (e) { }
}

export function jouerSon(nom) {
    if (!sonsActifs() || document.body.classList.contains('en-jeu') || document.hidden) return;
    try {
        let a = sons[nom];
        if (!a) { a = sons[nom] = new Audio(`assets/sons/${nom}.ogg`); a.preload = 'auto'; }
        a.volume = VOLUMES[nom] ?? .2;
        a.currentTime = 0;
        a.play().catch(() => { });
    } catch (e) { /* pas de son : tant pis */ }
}

const SURVOL = '.rail-btn, .play-btn, .hn-action, .hn-avent-ouvrir, .hn-carte, .pb-onglet, .bouton-or, .bouton-clair, .pa-case.aujourdhui, .tb-support, .tb-joueur';

/** Branche les sons sur tout le launcher (une fois). */
export function initSons() {
    document.addEventListener('mouseover', e => {
        const b = e.target.closest?.(SURVOL);
        if (!b || b.contains(e.relatedTarget)) return;
        const t = performance.now();
        if (t - dernierSurvol < 90) return;
        dernierSurvol = t;
        jouerSon('survol');
    });
    document.addEventListener('click', e => {
        const t = e.target.closest?.('button, .nav-settings-btn, .close-btn, .pa-case, .diapo-vignette, [data-aller]');
        if (!t) return;
        if (t.closest('.play-btn')) return jouerSon('jouer');
        if (t.closest('.hn-avent-ouvrir, .pa-case.aujourdhui, .pa-jouer')) return jouerSon('cadeau');
        if (t.closest('.rail-btn, [data-aller]')) return jouerSon('page');
        jouerSon('clic');
    }, true);
    const popup = document.querySelector('.popup');
    if (popup) new MutationObserver(() => { if (getComputedStyle(popup).display !== 'none') jouerSon('ouvrir'); })
        .observe(popup, { attributes: true, attributeFilter: ['style'] });

    // réglage « Sons du launcher »
    const boite = document.querySelector('.sons-box');
    if (!boite) return;
    const oui = boite.querySelector('.sons-oui'), non = boite.querySelector('.sons-non');
    const afficher = () => { oui?.classList.toggle('neige-choisi', sonsActifs()); non?.classList.toggle('neige-choisi', !sonsActifs()); };
    afficher();
    boite.addEventListener('click', e => {
        if (e.target === oui) choisirSons(true); else if (e.target === non) choisirSons(false); else return;
        afficher();
    });
}
