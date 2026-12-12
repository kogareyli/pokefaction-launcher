/**
 * 3.7.25 (Eddy : « le truc des mises à jour c'est nul, c'est vraiment laid ») : la carte de progression du bas de l'accueil
 * (panels/home.html, .pj-carte), pendant la vérification, la mise à jour du jeu, son installation et son lancement, et pendant
 * la mise à jour du launcher. Cadre façon Minecraft : case d'inventaire avec un objet, barre en blocs, 4 étapes ; états propres :
 * vérification, téléchargement, installation, lancement, terminé, erreur (Réessayer / Fermer).
 * Seul l'affichage change : les événements viennent toujours de panels/home.js (minecraft-java-core, electron-updater).
 */
const OBJETS = 'assets/images/';
const ETAPES = {
    preparation: { num: 0, titre: 'Préparation', objet: 'icon/icon.png' },
    verification: { num: 1, titre: 'Vérification des fichiers', objet: 'icon/icon.png' },
    telechargement: { num: 2, titre: 'Mise à jour du jeu', objet: 'noel/mc/cadeau-rouge.png' },
    installation: { num: 3, titre: 'Installation', objet: 'noel/mc/cadeau-vert.png' },
    lancement: { num: 4, titre: 'Lancement de Minecraft', objet: 'icon/icon.png' },
    termine: { num: 4, titre: 'C’est parti !', objet: 'noel/mc/sapin.png' },
    launcher: { num: 0, titre: 'Mise à jour du launcher', objet: 'noel/mc/cadeau-or.png' },
    erreur: { num: 0, titre: 'Le lancement a échoué', objet: 'icon/icon.png' },
};

let debutDl = 0;
const carte = () => document.querySelector('.info-starting-game');
const el = sel => carte()?.querySelector(sel);
const nombre = (n, max = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: max });
const mo = n => nombre(n / 1048576, n >= 104857600 ? 0 : 1);

/** Gardé pour les appels existants : la carte est déjà dans home.html. */
export function preparerCarte() { return carte(); }

/** Étape en cours : preparation | verification | telechargement | installation | lancement | termine | launcher | erreur */
export function etapeJeu(nom, detail = '', titre = '') {
    const c = carte();
    if (!c) return;
    const e = ETAPES[nom] || ETAPES.preparation;
    if (c.dataset.etat !== nom) {
        c.dataset.etat = nom;
        if (nom === 'telechargement' || nom === 'launcher') debutDl = Date.now();
        else infosDl({});
        fichierJeu('');
        const img = el('.pj-objet');
        if (img && !img.src.endsWith(e.objet)) img.src = OBJETS + e.objet;
        el('.pj-pas')?.querySelectorAll('i').forEach((p, i) => { p.className = i + 1 < e.num || nom === 'termine' ? 'fait' : i + 1 === e.num ? 'encours' : ''; });
        el('.pj-etape-num').textContent = e.num ? `Étape ${e.num} sur 4` : '';
        c.classList.toggle('pj-sans-pas', !e.num);
        if (nom === 'termine') { el('.barre')?.classList.remove('attente'); el('.barre-remplie')?.style.setProperty('--p', '100%'); el('.info-pourcent').textContent = ''; }
    }
    el('.pj-etape').textContent = titre || (detail ? `${e.titre} · ${detail}` : e.titre);
}

// Le téléchargeur de la bibliothèque donne parfois seulement le genre de fichier : on l'écrit en français
const GENRES = { Libraries: 'Bibliothèques du jeu', Assets: 'Sons et textures', CFILE: 'Fichiers du modpack', Java: 'Java', jre: 'Java', Mojang: 'Fichiers de Minecraft' };

/** Fichier en cours : son nom (le chemin est réduit au nom), ou son genre en français. */
export function fichierJeu(nom) {
    const f = el('.pj-fichier');
    if (!f) return;
    const court = String(nom || '').split(/[\\/]/).pop();
    f.textContent = GENRES[court] || court;
}

/** Quantité (octets), vitesse (octets/s) et temps restant (s) : seules les clés données changent ; infosDl({}) efface tout. */
export function infosDl(o = {}) {
    const q = el('.pj-quantite'), v = el('.pj-vitesse'), r = el('.pj-reste');
    if (!q) return;
    if (!Object.keys(o).length) { q.textContent = v.textContent = r.textContent = ''; return; }
    if ('fait' in o) q.textContent = o.total > 0 ? `${mo(o.fait)} / ${mo(o.total)} Mo` : '';
    if ('vitesse' in o) v.textContent = o.vitesse > 0 ? `${nombre(o.vitesse / 1048576)} Mo/s` : '';
    if ('reste' in o) r.textContent = dureeTexte(o.reste);
}

export function dureeTexte(s) {
    if (!Number.isFinite(s) || s <= 0) return '';
    s = Math.round(s);
    if (s < 60) return `encore ${s} s`;
    const m = Math.floor(s / 60), h = Math.floor(m / 60);
    if (h) return `encore ${h} h ${String(m % 60).padStart(2, '0')}`;
    return `encore ${m} min${m < 10 && s % 60 ? ` ${s % 60} s` : ''}`;
}

/** Temps restant estimé depuis le début du téléchargement (quand la bibliothèque ne le donne pas encore). */
export function resteEstime(fait, total) {
    if (!debutDl || !(fait > 0) || !(total > fait)) return undefined;
    const ecoule = (Date.now() - debutDl) / 1000;
    if (ecoule < 2) return undefined;
    return (total - fait) / (fait / ecoule);
}

/**
 * Erreur : la carte reste, en rouge, avec Réessayer et Fermer. Le bouton Jouer revient avec l'un ou l'autre
 * (Réessayer relance ensuite l'action d'avant : le jeu, ou la mise à jour du launcher).
 */
export function erreurJeu(message, reessayer, titre = '') {
    const c = carte();
    if (!c) return;
    etapeJeu('erreur', '', titre);
    const texte = c.querySelector('.info-starting-game-text');
    if (texte) texte.textContent = message || 'Vérifie ta connexion internet, puis réessaie.';
    c.querySelector('.info-pourcent').textContent = '';
    c.querySelector('.barre')?.classList.remove('attente');
    const jouer = document.querySelector('.play-instance');
    if (jouer) jouer.style.display = 'none';
    c.style.display = 'block';
    const finir = () => {
        c.style.display = 'none';
        delete c.dataset.etat;
        if (jouer) jouer.style.display = 'flex';
    };
    el('.pj-reessayer').onclick = () => { finir(); reessayer?.(); };
    el('.pj-fermer').onclick = finir;
    setTimeout(() => el('.pj-reessayer')?.focus({ preventScroll: true }), 50);
}
