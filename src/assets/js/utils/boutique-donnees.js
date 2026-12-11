/**
 * Noël 2026 : les offres de la boutique, COPIÉES du site (PokeFaction-Site/src/donnees/boutique.ts et maj.ts, textes validés par
 * Eddy). Rien n'est inventé ici. Les prix du moment viennent du serveur des comptes (pf_boutique_offres, le même que le site) :
 * ces prix-ci ne servent que si le serveur ne répond pas. Le paiement se fait toujours sur le site (bouton « Voir sur le site »).
 * Contenu des grades et du passe : SECRET (on montre l'envie, jamais la liste des récompenses).
 * À mettre à jour en même temps que le site (mêmes identifiants que pf_catalogue / pf_boutique_offres).
 */
export const SITE = 'https://xn--pokfaction-d7a.com';

export const monnaie = {
    nom: 'Écailles',
    explication: 'Les Écailles se dépensent en jeu, dans la boutique premium du /menu : apparences d’armure, apparences pour tes Pokémon, chapeaux, effets de capture, titres, et des avantages Pokémon.'
};

export const offres = [
    { id: 'grade_shiny', categorie: 'grade', nom: 'Grade Shiny', prix: 20, couleur: '#F5B50C', badge: 'shiny.png', adresse: 'grade-shiny',
        phrase: 'Brille dès ton arrivée.',
        puces: ['Ton badge Shiny partout : chat, liste des joueurs, au-dessus de ta tête', 'Des apparences exclusives', 'Des récompenses secrètes, à découvrir en jeu'] },
    { id: 'grade_mega', categorie: 'grade', nom: 'Grade Méga', prix: 70, couleur: '#E8336F', badge: 'mega.png', adresse: 'grade-mega',
        phrase: 'Sors vraiment du lot.',
        puces: ['Ton badge Méga partout : chat, liste des joueurs, au-dessus de ta tête', 'Tout le grade Shiny, et plus encore', 'Plus de récompenses secrètes que le Shiny'] },
    { id: 'grade_rayquaza', categorie: 'grade', nom: 'Grade Rayquaza', prix: 110, couleur: '#3FBF8F', badge: 'rayquaza.png', adresse: 'grade-rayquaza', pastilles: ['populaire'],
        phrase: 'Le grade ultime.',
        puces: ['Ton badge Rayquaza partout : chat, liste des joueurs, au-dessus de ta tête', 'Le passe Premium de la saison offert, avec ses avantages Pokémon', 'Le plus de récompenses secrètes du serveur'] },
    { id: 'passe_premium', categorie: 'passe', nom: 'Passe de combat Premium', prix: 15, couleur: '#F5B50C', icone: 'menu-passe.png', adresse: 'passe', pastilles: ['populaire', 'noel'],
        phrase: '30 paliers de récompenses, que tu montes en jouant.',
        puces: ['Tous les avantages Pokémon pendant la saison : XP, chromatiques, œufs, captures', '30 paliers Premium, avec un objet en 3D aux paliers 10, 20 et 30', 'Une récompense de Noël en décembre'] },
    { id: 'ecailles_500', categorie: 'ecailles', nom: '500 Écailles', prix: 4.99, ecailles: 500, image: 'ecailles-tas.webp', phrase: 'Pour une première apparence.' },
    { id: 'ecailles_1100', categorie: 'ecailles', nom: '1 100 Écailles', prix: 9.99, ecailles: 1100, bonus: 100, image: 'ecailles-petit.webp', phrase: '100 Écailles offertes.' },
    { id: 'ecailles_2400', categorie: 'ecailles', nom: '2 400 Écailles', prix: 19.99, ecailles: 2400, bonus: 400, image: 'ecailles-moyen.webp', phrase: '400 Écailles offertes.', pastilles: ['populaire'] },
    { id: 'ecailles_6500', categorie: 'ecailles', nom: '6 500 Écailles', prix: 49.99, ecailles: 6500, bonus: 1500, image: 'ecailles-gros.webp', phrase: '1 500 Écailles offertes.' },
];

/** Apparences d'armure (boutique premium du jeu, en Écailles) : changent l'image de l'armure portée, pas sa protection. */
export const apparencesArmure = [
    { id: 'apparence_dracaufeu_chromatique', nom: 'Dracaufeu chromatique', prix: 1200, icone: 'apparence-dracaufeu-chromatique.png' },
    { id: 'apparence_rayquaza', nom: 'Rayquaza, couleurs d’origine', prix: 1200, icone: 'apparence-rayquaza.png' },
    { id: 'apparence_lugia_chromatique', nom: 'Lugia chromatique', prix: 1000, icone: 'apparence-lugia-chromatique.png' },
    { id: 'apparence_lucario_chromatique', nom: 'Lucario chromatique', prix: 1000, icone: 'apparence-lucario-chromatique.png' },
    { id: 'apparence_electhor_galar', nom: 'Électhor de Galar', prix: 900, icone: 'apparence-electhor-galar.png' },
];

/** Avantages Pokémon (passe Premium tant qu'il est actif, ou un par un en Écailles dans le jeu) : sans chiffres (décision d'Eddy). */
export const avantages = [
    { id: 'xp', titre: 'Plus d’XP', texte: 'Tes Pokémon gagnent plus d’expérience en combat.', icone: 'exp-share.png' },
    { id: 'chromatique', titre: 'Plus de chromatiques', texte: 'Plus de chance de croiser des Pokémon chromatiques près de toi.', icone: 'shiny-stone.png' },
    { id: 'capture', titre: 'Captures', texte: 'Une capture ratée réussit parfois quand même (jamais les légendaires).', icone: 'ultra-ball.png' },
    { id: 'oeufs', titre: 'Œufs', texte: 'Tes œufs éclosent plus vite.', icone: 'lucky-egg.png' },
    { id: 'quotidien', titre: 'Cadeau du jour', texte: 'Plus d’argent et des Super Balls chaque jour.', icone: 'great-ball.png' },
    { id: 'pc', titre: 'Boîtes de PC', texte: 'Des boîtes de PC en plus, pour toujours.', icone: 'luxury-ball.png' },
];
export const avantagesNote = 'Des avantages modérés : un joueur gratuit n’est jamais bloqué.';

/** Nouveautés de l'accueil (colonne de droite) : des offres et nouveautés réelles, avec leur page. */
export const nouveautesAccueil = [
    { titre: 'Passe Premium', texte: 'Une récompense de Noël en décembre', image: 'assets/images/noel/present-a-cube.webp', aller: 'boutique', bouton: 'Voir' },
    { titre: 'Calendrier de l’Avent', texte: 'Une case à ouvrir chaque jour jusqu’au 24', image: 'assets/images/noel/sock-red-cane.webp', aller: 'avent', bouton: 'Ouvrir' },
    { titre: 'Pokémon en tenue de Noël', texte: 'Tout décembre, une tenue par espèce', image: 'assets/images/noel/wreath-decorated.webp', url: `${SITE}/decouvrir`, bouton: 'Découvrir' },
];

export const euros = n => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')) + ' €';
export const nombre = n => Number(n).toLocaleString('fr-FR').replace(/ | /g, ' ');
