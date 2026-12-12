/**
 * Noël 2026 : page « Mon profil » (barre du haut). Le skin du joueur en volume, son grade et sa faction, et ses vrais chiffres
 * envoyés par le serveur (pf_mon_profil) : temps de jeu, badges, argent, Pokédex, captures, shiny, niveau max, missions, équipe.
 * Sans profil (jamais joué sur le serveur) : on le dit simplement, sans chiffres.
 */
import { changePanel } from '../utils.js';
import { profilJoueur, compteActuel, nombre } from '../utils/profil-joueur.js';
import { textureDuCompte, construirePerso } from '../utils/perso3d.js';
import { visionneuse3D } from '../utils/skin-3d.js';

const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
const echapper = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ilYA(ms) {
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 2) return 'à l’instant';
    if (min < 60) return `il y a ${min} min`;
    if (min < 48 * 60) return `il y a ${Math.round(min / 60)} h`;
    return `il y a ${Math.round(min / 1440)} jours`;
}

/** Écran vide ou d'erreur : une image, ce qui se passe, et quoi faire (un bouton). */
function vide(image, titre, texte, bouton = '') {
    return `<div class="pp-vide"><img src="assets/images/noel/${image}" alt=""><h3>${titre}</h3><p>${texte}</p>${bouton}</div>`;
}

export default class Profil {
    static id = 'profil';

    async init(config) {
        this.config = config;
        const panneau = document.querySelector('.panel.profil');
        if (panneau) new MutationObserver(() => { if (panneau.classList.contains('active')) this.charger(); })
            .observe(panneau, { attributes: true, attributeFilter: ['class'] });
        document.querySelector('.pp-rafraichir')?.addEventListener('click', () => this.charger(true));
        document.querySelector('.pp-contenu')?.addEventListener('click', e => {
            if (e.target.closest('.pp-reessayer')) this.charger(true);
            if (e.target.closest('.pp-ajouter-compte')) { changePanel('settings'); document.querySelector('.nav-settings-btn#account')?.click(); }
        });
        document.querySelector('.pp-skin-btn')?.addEventListener('click', () => {
            changePanel('settings');
            document.querySelector('.nav-settings-btn#skin')?.click();
        });
    }

    async charger(forcer = false) {
        const zone = document.querySelector('.pp-contenu');
        const { compte, configClient } = await compteActuel();
        document.querySelector('.pp-pseudo').textContent = compte?.name || '—';
        const skin = document.querySelector('.pp-skin');
        if (skin && skin.dataset.pour !== (compte?.name || '')) {
            skin.dataset.pour = compte?.name || '';
            // 3.7.25 : skin en 3D qu'on tourne à la souris ; sans WebGL, le personnage CSS d'avant
            textureDuCompte(compte, configClient).then(async t => { if (t && !(await visionneuse3D(skin, t))) await construirePerso(skin, t, 9); }).catch(() => { });
        }
        if (!compte) { zone.innerHTML = vide('snowman-hat.webp', 'Aucun compte connecté', 'Connecte-toi pour voir tes badges, ton Pokédex et ton équipe.', '<button class="bouton-or pp-ajouter-compte">Ajouter un compte</button>'); return; }
        if (!zone.querySelector('.pp-grille')) zone.innerHTML = '<div class="pp-vide pp-chargement"><p>Chargement de ton profil…</p></div>';
        const r = await profilJoueur(this.config, forcer);
        const sous = document.querySelector('.pp-sous');
        if (!r) {
            zone.innerHTML = vide('snowman-hat.webp', 'Profil indisponible pour le moment', 'Le launcher n’arrive pas à joindre le serveur des profils. Vérifie ta connexion internet, puis réessaie.', '<button class="bouton-clair pp-reessayer">Réessayer</button>');
            sous.textContent = '';
            return;
        }
        if (r.aucun || !r.donnees) {
            zone.innerHTML = vide('mc/cadeau-rouge.png', `Ton aventure commence ici, ${echapper(r.pseudo || compte.name)} !`, 'Joue une première fois sur PokéFaction : tes badges, ton Pokédex et ton équipe apparaissent ici quelques minutes après.', '<button class="bouton-or" data-aller="home">Aller jouer</button>');
            sous.textContent = '';
            return;
        }
        const d = r.donnees;
        const couleur = /^#[0-9A-F]{6}$/i.test(d.gradeCouleur || '') ? d.gradeCouleur : '';
        sous.innerHTML = `${d.grade ? `<span class="pp-grade" style="${couleur ? `color:${couleur}` : ''}">${echapper(d.grade)}</span>` : ''}${d.faction ? `<span>Faction <b>${echapper(d.faction)}</b></span>` : '<span>Sans faction</span>'}`;
        const total = Math.max(1, d.arenesTotal || 8);
        const cases = [
            ['Niveau max', d.limite > 0 ? `${d.limite}` : '–', 'de tes Pokémon'],
            ['Argent', `${nombre(d.argent)} $`, 'en jeu'],
            ['Temps de jeu', `${String(d.heures ?? 0).replace('.', ',')} h`, 'sur le serveur'],
            ['Pokédex', nombre(d.especes), 'espèces'],
            ['Captures', nombre(d.captures), 'Pokémon'],
            ['Shiny', nombre(d.shiny), 'trouvés'],
            ['Missions du jour', `${d.missions ?? 0} / 3`, 'aujourd’hui'],
        ];
        const equipe = (d.equipe || []).map(p => `
            <div class="pp-pokemon${p.shiny ? ' shiny' : ''}" title="${echapper(p.nom)}${p.shiny ? ' (shiny)' : ''}">
                <img src="${SPRITES}/${p.shiny ? 'shiny/' : ''}${Number(p.dex) || 0}.png" alt="" loading="lazy">
                <b>${echapper(p.nom)}</b><span>niv. ${Number(p.niveau) || 0}</span>
            </div>`).join('');
        zone.innerHTML = `
            <div class="pp-badges">
                <div class="pp-badges-haut"><b>${d.arenes ?? 0} badge${(d.arenes || 0) > 1 ? 's' : ''} sur ${total}</b>${d.prochaineArene ? `<span>Prochaine arène : ${echapper(d.prochaineArene)}</span>` : '<span>Toutes les arènes sont battues : en route pour la Ligue !</span>'}</div>
                <div class="pp-barre"><i style="width:${Math.min(100, Math.round(100 * (d.arenes || 0) / total))}%"></i></div>
            </div>
            <div class="pp-grille">${cases.map(([t, v, s]) => `<div class="pp-case"><span>${t}</span><b>${echapper(v)}</b><small>${s}</small></div>`).join('')}</div>
            <h3 class="pp-titre-equipe">Mon équipe</h3>
            <div class="pp-equipe">${equipe || '<p class="pp-maj">Aucun Pokémon dans ton équipe pour le moment.</p>'}</div>
            <p class="pp-maj">Mis à jour ${d.vuLe ? ilYA(d.vuLe) : ''}, toutes les 5 minutes pendant que tu joues.</p>`;
    }
}
