/**
 * 3.7.18 : musique de Noël sur l'accueil (Eddy, 5/12 : « mets le lecteur, il se lance tout seul sur la musique »).
 * Lecteur YouTube OFFICIEL (chaîne LISAOfficialVEVO, intégration autorisée) : rien n'est téléchargé ni hébergé chez nous.
 * Règles YouTube respectées : le lecteur reste visible (356 × 200), un seul lecteur, lecture automatique seulement
 * quand l'accueil est affiché, pause quand il ne l'est plus (autre page, fenêtre réduite, partie lancée) : pas de lecture en fond.
 * Seulement pendant la saison de Noël (1er décembre → 6 janvier), comme la neige. Si le joueur met pause lui-même,
 * le launcher s'en souvient et ne relance plus la musique tout seul (il peut la remettre avec le bouton lecture).
 * Le Referer demandé par YouTube est ajouté côté processus principal (utils/referer-youtube.js).
 */

import { estNoel } from './noel.js';

const VIDEO = 'DJ4v8fUcTvA'; // LISA - Christmas Came Early (Visualizer), LISAOfficialVEVO
const CLE = 'pf-musique';
const VOLUME = 35;

function autoriseeParLeJoueur() {
    try { return localStorage.getItem(CLE) !== 'non'; } catch (e) { return true; }
}

function retenir(oui) {
    try { if (oui) localStorage.removeItem(CLE); else localStorage.setItem(CLE, 'non'); } catch (e) { /* stockage indisponible */ }
}

function accueilVisible() {
    const b = document.body;
    return b.dataset.panel === 'home' && !b.classList.contains('en-jeu') && document.visibilityState === 'visible';
}

export function initMusique() {
    try {
        const zone = document.querySelector('.musique-noel');
        if (!zone || !estNoel()) return;

        let cadre = null, etat = -1, pauseParNous = false;
        const envoyer = (func, args = []) => {
            try { cadre?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch (e) { /* lecteur pas prêt */ }
        };

        const creer = () => {
            const auto = autoriseeParLeJoueur() ? 1 : 0;
            cadre = document.createElement('iframe');
            cadre.className = 'musique-noel-lecteur';
            cadre.title = 'LISA - Christmas Came Early';
            cadre.width = '356';
            cadre.height = '200';
            cadre.allow = 'autoplay; encrypted-media; picture-in-picture';
            cadre.referrerPolicy = 'strict-origin-when-cross-origin';
            cadre.src = `https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=${auto}&loop=1&playlist=${VIDEO}&rel=0&enablejsapi=1&playsinline=1&hl=fr`;
            cadre.addEventListener('load', () => {
                try { cadre.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'pf-musique' }), '*'); } catch (e) { /* rien */ }
                [600, 1500, 3000].forEach(ms => setTimeout(() => {
                    envoyer('addEventListener', ['onStateChange']);
                    envoyer('setVolume', [VOLUME]);
                }, ms));
            });
            zone.appendChild(cadre);
            zone.classList.add('prete');
        };

        // État du lecteur (1 = lecture, 2 = pause) : sert à savoir si c'est le joueur qui a mis pause
        window.addEventListener('message', ev => {
            if (!cadre || ev.source !== cadre.contentWindow) return;
            let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (e) { return; }
            const s = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
            if (typeof s !== 'number' || s === etat) return;
            etat = s;
            if (s === 1) { pauseParNous = false; retenir(true); }
            else if (s === 2 && !pauseParNous && accueilVisible()) retenir(false);
        });

        const suivre = () => {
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
