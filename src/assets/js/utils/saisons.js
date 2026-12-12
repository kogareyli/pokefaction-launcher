/**
 * 3.7.27 (Eddy : « dans le Profil, mets les saisons, bêta, etc., car là il y a que les Pokémon de la bêta ») : la section « Saisons »
 * de la page Profil. Rien n'est inventé : les chiffres viennent du profil envoyé par le serveur (pf_mon_profil, voir profil-joueur.js),
 * et une info absente s'affiche « — ».
 *
 * Le profil est UNE photo (la dernière envoyée par le serveur, champ vuLe) : elle appartient à la saison pendant laquelle elle a été
 * prise. Photo d'avant l'ouverture de la Saison 1 → carte Bêta ; photo d'après → carte Saison 1.
 *
 * « Pokémon les plus utilisés » (Eddy : « chaque saison, ça enregistre tes Pokémon de fin de saison les plus utilisés ») : le serveur
 * les relèvera à la fin de chaque saison (format à venir). La rangée est rendue par rangeePokemon(liste), à brancher sur ces données.
 * En attendant : la Bêta montre les Pokémon que le profil a gardés de la bêta (s'il date de la bêta), la Saison 1 des cases vides.
 *
 * 3.7.29 : les vraies saisons. Quand la réponse de pf_mon_profil a la clé « saisons » (migration 20261212150000_saisons_pokemon.sql,
 * comptage du mod : SaisonsPokemon.java), chaque onglet prend sa saison : dates, top 6 (Bêta : équipe de fin de bêta ; saison en
 * cours : top provisoire ; saison finie : la photo de fin de saison). Sans la clé (migration pas encore appliquée) : l'affichage
 * de la 3.7.28, sans aucun changement.
 * Format (agent S) : [{ id: 'beta'|'s1'…, nom, ordre, enCours, debut?, fin, mesure: 'equipe'|'utilisation', source, compteDepuis?,
 * photoLe?, maj, top: [{ rang, uuid?, espece?, nom, dex, forme?, chromatique, surnom?, niveau, combats?, victoires?,
 * minutesEquipe?, minutesSorti?, score? }] }].
 */

import { nombre } from './profil-joueur.js';

const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
// 3.7.30 (Eddy : « mon équipe n'a pas d'images, ce sont les nouveaux Pokémon : mets-les en 2D, en pixel ») : les Pokémon de PokéFaction
// (n° 2000 et plus, absents de PokeAPI) ont un sprite pixel du launcher, calculé depuis leur modèle du jeu (3d-pokefaction/sprites-pf).
const SPRITES_PF = new Set(['astreon','aurorion','balunette','boreel','carapyre','cetastral','chronogivre','craterox','duvolt','eclipsor','eueu','eug','eugeo','falochat','fanalion','fulgoral','galvaloup','griffoudre','lampaton','louvolt','nebaleine','prismaille','ryry','ryu','ryuk','solarion','tortison','volplume','voltigarou']);
const DEX_PF = {2064:'astreon',2054:'aurorion',2043:'balunette',2052:'boreel',2047:'carapyre',2045:'cetastral',2061:'chronogivre',2048:'craterox',2026:'duvolt',2062:'eclipsor',2073:'eueu',2074:'eug',2075:'eugeo',2030:'falochat',2031:'fanalion',2063:'fulgoral',2050:'galvaloup',2028:'griffoudre',2029:'lampaton',2049:'louvolt',2044:'nebaleine',2053:'prismaille',2070:'ryry',2071:'ryu',2072:'ryuk',2060:'solarion',2046:'tortison',2027:'volplume',2051:'voltigarou'};
/** Sprite pixel d'un Pokémon de PokéFaction (par espèce, sinon par n° du Pokédex), ou null. */
export function spritePf(dex, espece) {
    const e = idEspece(espece);
    const id = SPRITES_PF.has(e) ? e : DEX_PF[Number(dex)] || null;
    return id ? `assets/images/pokemon-pf/${id}.png` : null;
}
const idEspece = e => String(e ?? '').toLowerCase().replace(/^[a-z_]+:/, '').replace(/[^a-z0-9]/g, '');
const echapper = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Les saisons, dans l'ordre. debut / fin : dates connues (null = pas encore connue, affichée « — »). */
export const SAISONS = [
    { id: 'beta', nom: 'Bêta', etat: 'finie', debut: null, fin: '2026-11-22T21:25:00+01:00' },       // fin de la bêta : 22/11 à 21 h 25
    { id: 's1', nom: 'Saison 1', etat: 'en-cours', debut: '2026-12-05T20:00:00+01:00', fin: null },  // ouverture du serveur : 5/12 à 20 h
    { id: 's2', nom: 'Saison 2', etat: 'bientot' },
    { id: 's3', nom: 'Saison 3', etat: 'bientot' },
];

/**
 * La saison à laquelle appartient une photo du profil prise à « quand » (ms) ; sans date : la saison en cours.
 * liste (3.7.29, facultative) : les saisons du serveur (saisonsDuServeur), pour trouver la saison qui contient la date.
 */
export function saisonDuProfil(quand, liste = null) {
    const debutS1 = Date.parse(SAISONS[1].debut);
    if (Number.isFinite(quand) && quand > 0 && quand < debutS1) return 'beta';
    if (!liste) return 's1';
    const dans = Number.isFinite(quand) && liste.find(s => s.id !== 'beta' && s.etat !== 'bientot' && s.debut
        && Date.parse(s.debut) <= quand && (!s.fin || quand < Date.parse(s.fin)));
    return dans ? dans.id : (liste.find(s => s.etat === 'en-cours')?.id || 's1');
}

const ordreDe = id => id === 'beta' ? 0 : Number(String(id).slice(1)) || 0;

/**
 * 3.7.29 : les onglets d'après les saisons du serveur (r.saisons), mêlées aux saisons connues (SAISONS) : le serveur a le dernier
 * mot (nom, dates, en cours ou finie) ; une saison qu'il ne connaît pas encore pour ce joueur garde les infos de SAISONS (sans top).
 * Les deux saisons d'après la dernière connue sont « Bientôt » (verrouillées). Chaque saison garde sa ligne du serveur (serveur).
 * L'ordre vient de l'id (beta 0, s1 1, s2 2…), comme le champ « ordre » du serveur.
 */
export function saisonsDuServeur(serveur) {
    const parId = new Map();
    for (const s of SAISONS) if (s.etat !== 'bientot') parId.set(s.id, { ...s, ordre: ordreDe(s.id), serveur: null });
    for (const x of Array.isArray(serveur) ? serveur : []) {
        if (!x || typeof x.id !== 'string' || !/^(beta|s\d+)$/.test(x.id)) continue;
        const base = parId.get(x.id) || { id: x.id, nom: x.id === 'beta' ? 'Bêta' : `Saison ${x.id.slice(1)}`, debut: null, fin: null };
        parId.set(x.id, {
            ...base,
            nom: typeof x.nom === 'string' && x.nom.trim() ? x.nom.trim() : base.nom,
            ordre: ordreDe(x.id),
            etat: x.enCours ? 'en-cours' : 'finie',
            debut: x.debut || base.debut || null,
            fin: x.fin || base.fin || null,
            serveur: x,
        });
    }
    // une seule saison en cours : si le serveur en annonce une, une saison connue d'avant (sans ligne du serveur) est finie
    const enCours = [...parId.values()].find(s => s.serveur?.enCours);
    if (enCours) for (const s of parId.values()) if (!s.serveur && s.etat === 'en-cours' && s.ordre < enCours.ordre) { s.etat = 'finie'; s.fin = s.fin || enCours.debut || null; }
    const liste = [...parId.values()].sort((a, b) => a.ordre - b.ordre);
    const n = Math.max(...liste.map(s => s.ordre));
    for (let i = 1; i <= 2; i++) liste.push({ id: `s${n + i}`, nom: `Saison ${n + i}`, etat: 'bientot', ordre: n + i });
    return liste;
}

/** 3.7.29 : le top d'une saison du serveur, au format de rangeePokemon (nom = le nom français). */
export function topDuServeur(saison) {
    return (Array.isArray(saison?.top) ? saison.top : []).filter(Boolean)
        .sort((a, b) => (Number(a.rang) || 99) - (Number(b.rang) || 99))
        .map(p => ({ espece: p.nom || p.espece, dex: p.dex, chromatique: !!p.chromatique, surnom: p.surnom, forme: p.forme,
            niveau: p.niveau, combats: p.combats, victoires: p.victoires }));
}

/** « 13 décembre » (heure de Paris). */
export const jourMois = iso => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : '';
};

// petits logos (traits simples, 24 × 24)
const TRAITS = {
    niveau: '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
    grade: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z"/><path d="M5 21h14"/>',
    argent: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.2c-.5-.8-1.5-1.2-2.5-1.2-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.4-2.5-1.2"/><path d="M12 6.5v11"/>',
    badges: '<circle cx="12" cy="15" r="6"/><path d="M8.5 10.2 6 2h4l2 5 2-5h4l-2.5 8.2"/>',
    temps: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pokedex: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    captures: '<circle cx="12" cy="12" r="9"/><path d="M3 12h6m6 0h6"/><circle cx="12" cy="12" r="3"/>',
    shiny: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
    calendrier: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    drapeau: '<path d="M5 22V4"/><path d="M5 4h12l-2 4 2 4H5"/>',
    verrou: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};
export const logo = (nom, classe = '') => `<svg class="pp-logo ${classe}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${TRAITS[nom] || ''}</svg>`;

const dateFr = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

/** Ligne des dates d'une saison : début, fin ou « fin dans X jours » (seulement si la date est connue). */
function lignesDates(s) {
    const morceaux = [];
    if (s.etat === 'finie') {
        morceaux.push(`${logo('drapeau')}<span>Terminée ${s.fin ? `le ${dateFr(s.fin)}` : '—'}</span>`);
    } else {
        morceaux.push(`${logo('calendrier')}<span>Depuis ${s.debut ? `le ${dateFr(s.debut)}` : '—'}</span>`);
        const reste = s.fin ? Math.ceil((Date.parse(s.fin) - Date.now()) / 86400000) : NaN;
        morceaux.push(`${logo('drapeau')}<span>${Number.isFinite(reste) && reste > 0 ? `Fin dans ${reste} jour${reste > 1 ? 's' : ''}` : 'Fin : —'}</span>`);
    }
    return morceaux.map(m => `<span class="pp-date">${m}</span>`).join('');
}

/** Nom lisible d'une espèce donnée par son nom (« cobblemon:lucario » → « Lucario ») ; '' si c'est un numéro. */
function nomEspece(espece) {
    if (espece == null || /^\d+$/.test(String(espece))) return '';
    const n = String(espece).split(':').pop().replace(/[_-]+/g, ' ').trim();
    return n.charAt(0).toUpperCase() + n.slice(1);
}

/**
 * Rangée « Pokémon les plus utilisés » : toujours 6 cases.
 * liste : [{ espece, forme, chromatique, surnom, niveau, dex }] (espece : nom ou numéro du Pokédex ; dex : numéro, facultatif).
 * Liste vide : 6 cases vides et le texte « vide ». Aucune case n'est inventée.
 */
export function rangeePokemon(liste, { vide = 'Enregistrés à la fin de la saison' } = {}) {
    const six = (Array.isArray(liste) ? liste : []).filter(Boolean).slice(0, 6);
    const cases = [];
    for (let i = 0; i < 6; i++) {
        const p = six[i];
        if (!p) { cases.push(`<div class="pp-top-case vide" aria-hidden="true">${logo('captures')}</div>`); continue; }
        const dex = Number(p.dex ?? (/^\d+$/.test(String(p.espece ?? '')) ? p.espece : NaN));
        const espece = nomEspece(p.espece);
        const nom = p.surnom || espece || (dex > 0 ? `n° ${dex}` : '—');
        const niveau = Number(p.niveau) > 0 ? `niv. ${Number(p.niveau)}` : '';
        const combats = Number(p.combats) > 0 ? `${Number(p.combats)} combat${Number(p.combats) > 1 ? 's' : ''}${Number(p.victoires) > 0 ? `, ${Number(p.victoires)} victoire${Number(p.victoires) > 1 ? 's' : ''}` : ''}` : '';
        const bulle = [nom, p.surnom && espece && p.surnom !== espece ? espece : '', p.forme ? `forme ${p.forme}` : '', p.chromatique ? 'chromatique' : '', niveau, combats]
            .filter(Boolean).join(' · ');
        const pf = spritePf(dex, p.espece);
        const image = pf ? `<img class="pp-sprite-pf" src="${pf}" alt="" loading="lazy">`
            : dex > 0 && dex < 2000 ? `<img src="${SPRITES}/${p.chromatique ? 'shiny/' : ''}${dex}.png" alt="" loading="lazy">` : logo('captures', 'pp-top-inconnu');
        cases.push(`<div class="pp-top-case${p.chromatique ? ' shiny' : ''}" title="${echapper(bulle)}">${image}<b>${echapper(nom)}</b><span>${echapper(niveau || '—')}</span></div>`);
    }
    return `<div class="pp-top${six.length ? '' : ' pp-top-vide'}"><div class="pp-top-cases">${cases.join('')}</div>${six.length ? '' : `<p class="pp-top-texte">${echapper(vide)}</p>`}</div>`;
}

/** Les onglets des saisons (les saisons à venir : verrouillées, « Bientôt »). liste : SAISONS, ou saisonsDuServeur(…) (3.7.29). */
export function ongletsSaisons(choisie, liste = SAISONS) {
    return `<div class="pp-onglets" role="tablist" aria-label="Saisons">${liste.map(s => s.etat === 'bientot'
        ? `<button class="pp-onglet verrouille" role="tab" aria-selected="false" aria-disabled="true" disabled title="${echapper(s.nom)} : bientôt">${logo('verrou')}<span>${echapper(s.nom)}</span><small>Bientôt</small></button>`
        : `<button class="pp-onglet${s.id === choisie ? ' actif' : ''}" role="tab" data-saison="${s.id}" aria-selected="${s.id === choisie}">${s.etat === 'en-cours' ? '<i class="pp-en-cours" title="En cours"></i>' : ''}<span>${echapper(s.nom)}</span></button>`).join('')}</div>`;
}

/**
 * La carte d'une saison. d : les données du profil si la photo appartient à cette saison, sinon null (tout s'affiche « — »).
 * extra : { equipe (rangée « Mon équipe », saison en cours seulement), top (liste pour rangeePokemon), videTop (texte des cases vides),
 *           message (phrase quand la saison n'a pas de chiffres), titreTop et sousTitreTop (3.7.29 : titre de la rangée du top) }.
 */
export function carteSaison(s, d, extra = {}) {
    const total = Math.max(1, Number(d?.arenesTotal) || 8);
    const couleur = /^#[0-9A-F]{6}$/i.test(d?.gradeCouleur || '') ? d.gradeCouleur : '';
    const chiffres = [
        ['niveau', 'Niv. max', 'Niveau max de tes Pokémon', d && d.limite > 0 ? `${d.limite}` : '—'],
        ['grade', 'Grade', 'Ton grade', d?.grade ? d.grade : '—', couleur],
        ['argent', 'Argent', 'Ton argent en jeu', d ? `${nombre(d.argent)} $` : '—'],
        ['badges', 'Badges', 'Badges d’arène gagnés', d ? `${Number(d.arenes) || 0} / ${total}` : '—'],
        ['temps', 'Temps de jeu', 'Temps de jeu sur le serveur', d && d.heures != null ? `${String(d.heures).replace('.', ',')} h` : '—'],
        ['pokedex', 'Pokédex', 'Espèces dans ton Pokédex', d ? nombre(d.especes) : '—'],
        ['captures', 'Captures', 'Pokémon capturés', d ? nombre(d.captures) : '—'],
        ['shiny', 'Shiny', 'Pokémon chromatiques trouvés', d ? nombre(d.shiny) : '—'],
    ];
    const etat = s.etat === 'en-cours' ? '<span class="pp-etat en-cours">En cours</span>' : '<span class="pp-etat finie">Terminée</span>';
    // 3.7.29 : « Mon équipe » et un top rempli ensemble : des cases un peu moins hautes, pour que tout tienne sans défiler
    const deuxRangees = extra.equipe != null && Array.isArray(extra.top) && extra.top.some(Boolean);
    const barre = d ? `
        <div class="pp-badges">
            <div class="pp-badges-haut"><b>${Number(d.arenes) || 0} badge${(d.arenes || 0) > 1 ? 's' : ''} sur ${total}</b>${s.etat === 'en-cours' ? (d.prochaineArene ? `<span>Prochaine arène : ${echapper(d.prochaineArene)}</span>` : '<span>Toutes les arènes sont battues : en route pour la Ligue !</span>') : ''}</div>
            <div class="pp-barre"><i style="width:${Math.min(100, Math.round(100 * (d.arenes || 0) / total))}%"></i></div>
        </div>` : '';
    return `
        <section class="pp-saison${deuxRangees ? ' deux-rangees' : ''}" role="tabpanel" aria-label="${echapper(s.nom)}">
            <header class="pp-saison-tete"><h3>${echapper(s.nom)}</h3>${etat}<div class="pp-dates">${lignesDates(s)}</div></header>
            ${d ? '' : `<p class="pp-saison-message">${echapper(extra.message || 'Pas de chiffres pour cette saison.')}</p>`}
            ${barre}
            <div class="pp-stats">${chiffres.map(([l, court, long, v, c]) => `<div class="pp-stat${v === '—' ? ' manque' : ''}" title="${echapper(long)}">${logo(l)}<b${c ? ` style="color:${c}"` : ''}>${echapper(v)}</b><small>${court}</small></div>`).join('')}</div>
            ${extra.equipe != null ? `<h4 class="pp-sous-titre">Mon équipe</h4>${extra.equipe}` : ''}
            <h4 class="pp-sous-titre">${echapper(extra.titreTop || 'Pokémon les plus utilisés')}${extra.sousTitreTop ? `<small>${echapper(extra.sousTitreTop)}</small>` : ''}</h4>
            ${rangeePokemon(extra.top, { vide: extra.videTop })}
        </section>`;
}
