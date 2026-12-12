/**
 * 3.7.18 : musique de Noël sur l'accueil (Eddy, 5/12 : « mets le lecteur, il se lance tout seul sur la musique »).
 * Lecteur YouTube OFFICIEL (vidéo choisie par Eddy, intégration autorisée) : rien n'est téléchargé ni hébergé chez nous.
 * Règles YouTube respectées : le lecteur reste visible (356 × 200), un seul lecteur, lecture automatique seulement
 * quand l'accueil est affiché, pause quand il ne l'est plus (autre page, fenêtre réduite, partie lancée) : pas de lecture en fond.
 * Seulement pendant la saison de Noël (1er décembre → 6 janvier), comme la neige. 3.7.21 (Eddy) : lecture automatique à chaque
 * ouverture (plus de mémoire de la pause d'une fois sur l'autre) et volume réduit de moitié. Une pause du joueur tient
 * jusqu'à la fermeture du launcher.
 * Le Referer demandé par YouTube est ajouté côté processus principal (utils/referer-youtube.js).
 * 3.7.26 (Eddy : « sur le Jouer y a toujours le truc noir quand on va dessus ») : le lecteur est une fenêtre à part (iframe d'un
 * autre processus), que la carte graphique peut afficher en noir, par-dessus tout et sans le fondu. Il reste caché (visibility)
 * tant qu'il charge (jusqu'à ce que la vidéo joue, ou 6 s au plus) et pendant le fondu de l'accueil ; à sa place, l'image de la
 * vidéo sur le fond des cartes. En 4:3 (320 × 240) comme la vidéo : plus de bandes noires sur les côtés.
 * 3.7.29 (Eddy : « baisse la taille de la vidéo YouTube et la grandeur ») : 267 × 200, le plus petit cadre permis par YouTube
 * (200 px au moins dans chaque sens). Qualité demandée : « small » (240p), assez pour un si petit cadre et moins de connexion.
 * YouTube peut ignorer cette demande (il choisit surtout d'après la taille du cadre, qui est maintenant plus petite).
 * 3.7.30 (Eddy : « remets-la de la même taille, juste moins longue ») : le lecteur reprend 320 × 240 (4:3), mais la page n'en
 * montre qu'un bandeau de 320 × 180 (haut et bas rognés, voir noel-da.css). Qualité basse gardée.
 */

import { estNoel } from './noel.js';

const VIDEO = 'N7EVAPELncc'; // 11/12 (Eddy : « change la musique, mets cette musique ») : Pokemon Music for Relaxing/Studying (Winter Edition), Sleepy Snorlax — intégration autorisée (oEmbed 200)
const CLE = 'pf-musique';
const VOLUME = 17;
const QUALITE = 'small'; // 3.7.29 : 240p
const MINIATURE = `https://i.ytimg.com/vi/${VIDEO}/hqdefault.jpg`; // l'image de la vidéo (4:3), montrée tant que le lecteur n'est pas prêt
const FONDU_MAX = 1500; // au plus : le lecteur réapparaît à la fin du fondu de la page (transitionend), sinon au bout de 1,5 s

function oublierAnciennePause() {
    try { localStorage.removeItem(CLE); } catch (e) { /* stockage indisponible */ }
}

function accueilAffiche() {
    const b = document.body;
    return b.dataset.panel === 'home' && !b.classList.contains('en-jeu');
}

function accueilVisible() {
    const b = document.body;
    return b.dataset.panel === 'home' && !b.classList.contains('en-jeu') && document.visibilityState === 'visible';
}

export function initMusique() {
    try {
        const zone = document.querySelector('.musique-noel');
        if (!zone || !estNoel()) return;
        oublierAnciennePause(); // 3.7.20 et avant : une pause bloquait la lecture auto pour toujours

        let cadre = null, etat = -1, pauseParNous = false, pret = false, etaitAffiche = false, arreterFondu = null;
        // le lecteur n'apparaît qu'une fois prêt (vidéo lancée ou en pause), ou au bout de 6 s quoi qu'il arrive
        const montrer = () => { if (pret) return; pret = true; zone.classList.remove('chargement'); };
        const envoyer = (func, args = []) => {
            try { cadre?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch (e) { /* lecteur pas prêt */ }
        };

        const creer = () => {
            const auto = 1;
            cadre = document.createElement('iframe');
            cadre.className = 'musique-noel-lecteur';
            cadre.title = 'Musique Pokémon d’hiver';
            cadre.width = '320';
            cadre.height = '240';
            cadre.allow = 'autoplay; encrypted-media; picture-in-picture';
            cadre.referrerPolicy = 'strict-origin-when-cross-origin';
            cadre.src = `https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=${auto}&loop=1&playlist=${VIDEO}&rel=0&enablejsapi=1&playsinline=1&hl=fr&vq=${QUALITE}`;
            cadre.addEventListener('load', () => {
                try { cadre.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'pf-musique' }), '*'); } catch (e) { /* rien */ }
                [600, 1500, 3000].forEach(ms => setTimeout(() => {
                    envoyer('addEventListener', ['onStateChange']);
                    envoyer('setVolume', [VOLUME]);
                    envoyer('setPlaybackQuality', [QUALITE]);
                }, ms));
                setTimeout(montrer, 6000);
            });
            zone.style.setProperty('--miniature', `url("${MINIATURE}")`);
            zone.classList.add('prete', 'chargement');
            zone.appendChild(cadre);
            setTimeout(montrer, 12000); // même si le lecteur ne répond jamais
        };

        // État du lecteur (1 = lecture, 2 = pause) : sert à savoir si c'est le joueur qui a mis pause
        window.addEventListener('message', ev => {
            if (!cadre || ev.source !== cadre.contentWindow) return;
            let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (e) { return; }
            const s = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
            if (s === 1 || s === 2 || s === 5) montrer(); // 1 lecture, 2 pause, 5 prête : l'image est là, plus de noir
            if (typeof s !== 'number' || s === etat) return;
            etat = s;
            if (s === 1) pauseParNous = false;
        });

        const suivre = () => {
            // en arrivant sur l'accueil : le lecteur reste caché pendant le fondu de la page (sinon il apparaît d'un coup, en noir)
            const affiche = accueilAffiche();
            if (affiche && !etaitAffiche) {
                arreterFondu?.();
                const page = zone.closest('.panel');
                const surFin = ev => { if (ev.target === page && ev.propertyName === 'opacity') fin(); };
                const minuteur = setTimeout(() => fin(), FONDU_MAX);
                const fin = () => { arreterFondu?.(); zone.classList.remove('fondu'); };
                arreterFondu = () => { clearTimeout(minuteur); page?.removeEventListener('transitionend', surFin); arreterFondu = null; };
                zone.classList.add('fondu');
                page?.addEventListener('transitionend', surFin);
            }
            etaitAffiche = affiche;
            if (accueilVisible()) {
                if (!cadre) return creer();
                if (pauseParNous) { pauseParNous = false; envoyer('playVideo'); }
            } else if (cadre && etat === 1) {
                pauseParNous = true;
                envoyer('pauseVideo');
            }
        };

        new MutationObserver(suivre).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-panel'] });
        document.addEventListener('visibilitychange', suivre);
        suivre();
    } catch (e) {
        console.error('[PokéFaction] Musique de Noël :', e);
    }
}
