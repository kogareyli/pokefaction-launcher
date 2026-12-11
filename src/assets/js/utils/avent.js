/**
 * Noël 2026 (Eddy : « mets en avant le calendrier de l'Avent ») : la carte du calendrier sur l'accueil et les pastilles « 1 ».
 * Le VRAI calendrier est dans le jeu (mod pokefaction-core, Avent.java) : 24 cases du 1er au 24 décembre, heure de Paris,
 * une case par jour à ouvrir le jour même (/avent ou /menu > Calendrier de l'Avent) ; les cases 1 à 4 se rattrapent tout le mois
 * (config aventRattrapage = 4). Le launcher ne connaît pas les récompenses ni les cases déjà prises : il montre le jour et y mène.
 * La pastille « 1 » s'efface quand le joueur a vu la page du calendrier ou lancé le jeu aujourd'hui.
 */
const CLE_VU = 'pf-avent-vu';
export const RATTRAPAGE = 4;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Aujourd'hui à Paris : { annee, mois (1-12), jour, cle 'AAAA-MM-JJ' }. */
export function aujourdhuiParis(date = new Date()) {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(date).reduce((o, x) => (o[x.type] = x.value, o), {});
    return { annee: Number(p.year), mois: Number(p.month), jour: Number(p.day), cle: `${p.year}-${p.month}-${p.day}` };
}

/** État du calendrier : avant (novembre), case (1 à 24), fini (25-31 décembre), hors (le reste de l'année). */
export function etatAvent(date = new Date()) {
    const a = aujourdhuiParis(date);
    if (a.mois === 12 && a.jour <= 24) return { etat: 'case', jour: a.jour, avantNoel: 25 - a.jour, ...a };
    if (a.mois === 12) return { etat: 'fini', jour: a.jour, ...a };
    if (a.mois === 11 && a.jour >= 24) return { etat: 'avant', jour: a.jour, ...a };
    return { etat: 'hors', jour: a.jour, ...a };
}

export function dateLisible(jour, mois = 12) {
    return `${jour === 1 ? '1er' : jour} ${MOIS[mois - 1]}`;
}

export function marquerVu() {
    try { localStorage.setItem(CLE_VU, aujourdhuiParis().cle); } catch (e) { /* pas grave */ }
    majPastilles();
}

function vuAujourdhui() {
    try { return localStorage.getItem(CLE_VU) === aujourdhuiParis().cle; } catch (e) { return false; }
}

/** Les pastilles « 1 » (barre du haut et barre de jeu) et la carte de l'accueil. */
export function majPastilles() {
    const e = etatAvent();
    const montrer = e.etat === 'case' && !vuAujourdhui();
    document.querySelectorAll('.avent-pastille').forEach(p => { p.hidden = !montrer; });

    const carte = document.querySelector('.hn-avent');
    if (!carte) return;
    carte.hidden = e.etat === 'hors';
    const phrase = carte.querySelector('.hn-avent-phrase');
    const bouton = carte.querySelector('.hn-avent-ouvrir');
    if (e.etat === 'case') {
        phrase.textContent = `La case du ${dateLisible(e.jour)} t’attend`;
        bouton.textContent = 'Ouvrir';
    } else if (e.etat === 'fini') {
        phrase.textContent = 'Joyeux Noël ! Le calendrier est fini, à l’année prochaine.';
        bouton.textContent = 'Voir';
    } else if (e.etat === 'avant') {
        phrase.textContent = 'La première case s’ouvre le 1er décembre.';
        bouton.textContent = 'Voir';
    }
}

/** Accueil : la carte et les boutons qui mènent au calendrier. */
export function initAvent() {
    majPastilles();
    setInterval(majPastilles, 60000); // minuit passe tout seul si le launcher reste ouvert
}
