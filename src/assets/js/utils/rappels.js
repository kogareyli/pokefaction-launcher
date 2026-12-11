/**
 * Noël 2026 : côté fenêtre, les réglages des notifications (Paramètres > Launcher) et le « j'ai joué aujourd'hui » envoyé au
 * processus principal (windows/evenements.js) quand une partie commence : plus de rappel ce jour-là, pastille du calendrier effacée.
 */
import { marquerVu } from './avent.js';
const { ipcRenderer } = require('electron');

export function initRappels() {
    // une partie commence (body.en-jeu, posé par l'accueil) : plus de rappel aujourd'hui
    new MutationObserver(() => {
        if (document.body.classList.contains('en-jeu') && !document.body.dataset.jouePrevenu) {
            document.body.dataset.jouePrevenu = '1';
            ipcRenderer.send('notif-joue');
            marquerVu();
        } else if (!document.body.classList.contains('en-jeu')) delete document.body.dataset.jouePrevenu;
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    const boite = document.querySelector('.notif-box');
    if (!boite) return;
    const etat = boite.querySelector('.notif-etat');
    const afficher = r => {
        if (!r) return;
        boite.querySelectorAll('.notif-choix').forEach(b => b.classList.toggle('neige-choisi', (b.dataset.valeur === 'oui') === !!r[b.dataset.notif]));
    };
    ipcRenderer.invoke('notif-reglages').then(afficher).catch(() => { if (etat) etat.textContent = 'Réglage indisponible pour le moment.'; });
    boite.addEventListener('click', async e => {
        const b = e.target.closest('.notif-choix');
        if (!b) return;
        try { afficher(await ipcRenderer.invoke('notif-reglages', { [b.dataset.notif]: b.dataset.valeur === 'oui' })); if (etat) etat.textContent = ''; }
        catch (err) { if (etat) etat.textContent = 'Le réglage n’a pas pu être enregistré. Relance le launcher puis réessaie.'; }
    });
}
