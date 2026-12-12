/**
 * Noël 2026 : page « Mon profil » (barre du haut). Le skin du joueur en volume, son grade et sa faction, et ses vrais chiffres
 * envoyés par le serveur (pf_mon_profil) : temps de jeu, badges, argent, Pokédex, captures, shiny, niveau max, missions, équipe.
 * Sans profil (jamais joué sur le serveur) : on le dit simplement, sans chiffres.
 * 3.7.27 : les chiffres sont rangés par saison (onglets Bêta, Saison 1, puis les saisons à venir verrouillées) : voir utils/saisons.js.
 * 3.7.29 : les vraies saisons du serveur (clé « saisons » de pf_mon_profil) quand elles existent ; sinon, l'affichage de la 3.7.28.
 */
import { changePanel } from '../utils.js';
import { profilJoueur, compteActuel, nombre } from '../utils/profil-joueur.js';
import { textureDuCompte, construirePerso } from '../utils/perso3d.js';
import { visionneuse3D } from '../utils/skin-3d.js';
import { SAISONS, saisonDuProfil, ongletsSaisons, carteSaison, rangeePokemon, saisonsDuServeur, topDuServeur, jourMois } from '../utils/saisons.js';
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
            const onglet = e.target.closest('.pp-onglet[data-saison]');
            if (onglet && this.dernier) { this.saison = onglet.dataset.saison; this.dessinerSaisons(); }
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
        if (!zone.querySelector('.pp-saison')) zone.innerHTML = '<div class="pp-vide pp-chargement"><p>Chargement de ton profil…</p></div>';
        const r = await profilJoueur(this.config, forcer);
        const sous = document.querySelector('.pp-sous');
        if (!r) {
            zone.innerHTML = vide('snowman-hat.webp', 'Profil indisponible pour le moment', 'Le launcher n’arrive pas à joindre le serveur des profils. Vérifie ta connexion internet, puis réessaie.', '<button class="bouton-clair pp-reessayer">Réessayer</button>');
            sous.textContent = '';
            return;
        }
        // 3.7.29 : les saisons du serveur (absentes tant que la migration n'est pas appliquée : on garde alors l'affichage d'avant)
        const saisons = Array.isArray(r.saisons) ? r.saisons : null;
        if ((r.aucun || !r.donnees) && saisons && saisons.some(x => Array.isArray(x?.top) && x.top.length)) {
            // pas de profil, mais des Pokémon comptés dans une saison : les saisons, sans chiffres de profil
            sous.textContent = '';
            const liste = saisonsDuServeur(saisons);
            const avecTop = liste.filter(x => x.serveur?.top?.length);
            if (!this.dernier || this.dernier.pour !== compte.name) this.saison = (avecTop.find(x => x.etat === 'en-cours') || avecTop[avecTop.length - 1]).id;
            this.dernier = { pour: compte.name, d: null, quand: NaN, proprietaire: null, saisons };
            this.dessinerSaisons();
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
        // la photo du profil appartient à la saison où elle a été prise (avant l'ouverture de la Saison 1 : la bêta)
        const quand = Number(d.vuLe) || Date.parse(r.maj_le || '') || NaN;
        const proprietaire = saisons ? saisonDuProfil(quand, saisonsDuServeur(saisons)) : saisonDuProfil(quand);
        if (!this.dernier || this.dernier.pour !== compte.name) this.saison = proprietaire;
        this.dernier = { pour: compte.name, d, quand, proprietaire, saisons };
        this.dessinerSaisons();
    }

    /** Les onglets des saisons et la carte de la saison choisie. */
    dessinerSaisons() {
        const zone = document.querySelector('.pp-contenu');
        if (!zone || !this.dernier) return;
        if (this.dernier.saisons) return this.dessinerSaisonsServeur();
        const { d, quand, proprietaire } = this.dernier;
        const s = SAISONS.find(x => x.id === this.saison && x.etat !== 'bientot') || SAISONS[1];
        const aMoi = s.id === proprietaire ? d : null;
        // l'équipe telle que le serveur l'envoie ({ nom, dex, niveau, shiny }) → le format de rangeePokemon
        const equipe = (d.equipe || []).map(p => ({ espece: p.nom, dex: p.dex, chromatique: !!p.shiny, niveau: p.niveau }));
        let extra;
        if (s.id === 'beta') {
            extra = { top: aMoi ? equipe : [], videTop: 'Pas de relevé de la bêta pour ce compte',
                message: 'Ton profil ne date pas de la bêta : pas de chiffres pour cette saison.' };
        } else {
            extra = { top: [], videTop: 'Enregistrés à la fin de la saison',
                equipe: aMoi ? rangeePokemon(equipe, { vide: 'Aucun Pokémon dans ton équipe pour le moment' }) : null,
                message: 'Joue sur PokéFaction : tes chiffres de la Saison 1 apparaissent ici quelques minutes après.' };
        }
        zone.innerHTML = `
            ${ongletsSaisons(s.id)}
            ${carteSaison(s, aMoi, extra)}
            <p class="pp-maj">${aMoi && s.etat === 'en-cours' ? `Missions du jour : ${Number(d.missions) || 0} / 3 · ` : ''}Profil mis à jour ${Number.isFinite(quand) ? ilYA(quand) : ''}, toutes les 5 minutes pendant que tu joues.</p>`;
    }

    /**
     * 3.7.29 : avec les saisons du serveur. Bêta : l'équipe de fin de bêta ; saison en cours : les plus utilisés en ce moment
     * (provisoire, « depuis le … » = début réel du comptage) ; saison finie : la photo de fin de saison. Les chiffres du profil
     * restent dans la saison où la photo du profil a été prise (comme avant) ; d peut manquer (pas de profil).
     */
    dessinerSaisonsServeur() {
        const zone = document.querySelector('.pp-contenu');
        const { d, quand, proprietaire, saisons } = this.dernier;
        const liste = saisonsDuServeur(saisons);
        const s = liste.find(x => x.id === this.saison && x.etat !== 'bientot') || liste.find(x => x.etat === 'en-cours') || liste[0];
        const aMoi = d && s.id === proprietaire ? d : null;
        const equipe = (d?.equipe || []).map(p => ({ espece: p.nom, dex: p.dex, chromatique: !!p.shiny, niveau: p.niveau }));
        const srv = s.serveur;
        // la Bêta sans ligne du serveur, mais un profil qui date de la bêta : son équipe, comme en 3.7.28
        const top = srv ? topDuServeur(srv) : (s.id === 'beta' && aMoi ? equipe : []);
        const message = !d ? 'Pas encore de profil envoyé par le serveur : seulement tes Pokémon de la saison.'
            : s.id === 'beta' ? 'Ton profil ne date pas de la bêta : pas de chiffres pour cette saison.'
                : s.etat === 'en-cours' ? `Joue sur PokéFaction : tes chiffres de la ${s.nom} apparaissent ici quelques minutes après.`
                    : 'Pas de chiffres de profil pour cette saison.';
        let extra;
        if (s.id === 'beta') {
            extra = { top, message, videTop: 'Pas de relevé de la bêta pour ce compte',
                titreTop: !srv || srv.mesure === 'equipe' ? 'Équipe de fin de bêta' : 'Les plus utilisés de la bêta' };
        } else if (s.etat === 'en-cours') {
            const depuis = jourMois(srv?.compteDepuis);
            extra = { top, message, titreTop: 'Les plus utilisés en ce moment', sousTitreTop: depuis ? `depuis le ${depuis}` : '',
                videTop: 'Rien de compté pour l’instant : joue avec tes Pokémon',
                equipe: aMoi ? rangeePokemon(equipe, { vide: 'Aucun Pokémon dans ton équipe pour le moment' }) : null };
        } else {
            const photo = jourMois(srv?.photoLe);
            extra = { top, message, titreTop: 'Les plus utilisés de la saison', sousTitreTop: photo ? `relevés le ${photo}` : '',
                videTop: 'Pas de relevé pour cette saison' };
        }
        // la ligne du bas, comme avant ; sans profil : quand les Pokémon de la saison en cours ont été comptés
        const maj = Date.parse(srv?.maj || '');
        const ligne = d ? `${aMoi && s.etat === 'en-cours' ? `Missions du jour : ${Number(d.missions) || 0} / 3 · ` : ''}Profil mis à jour ${Number.isFinite(quand) ? ilYA(quand) : ''}, toutes les 5 minutes pendant que tu joues.`
            : s.etat === 'en-cours' && Number.isFinite(maj) ? `Pokémon comptés ${ilYA(maj)}, toutes les 5 minutes pendant que tu joues.` : '';
        zone.innerHTML = `
            ${ongletsSaisons(s.id, liste)}
            ${carteSaison(s, aMoi, extra)}
            ${ligne ? `<p class="pp-maj">${ligne}</p>` : ''}`;
    }
}
