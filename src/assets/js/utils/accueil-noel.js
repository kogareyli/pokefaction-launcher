/**
 * Noël 2026 : ce que l'accueil a de nouveau, en plus du système d'avant (Jouer, actus, mises à jour : panels/home.js) :
 * les cartes « Nouveau » de droite, le personnage du joueur au centre, la version du launcher en bas à droite,
 * et le fond calculé sous Blender s'il est livré (assets/images/noel/fond-launcher.webp|jpg|png), sinon le ciel provisoire en CSS.
 */
import { nouveautesAccueil } from './boutique-donnees.js';
import { compteActuel } from './profil-joueur.js';
import { textureDuCompte, construirePerso } from './perso3d.js';
const { shell } = require('electron');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const echapper = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Le fond calculé (s'il existe dans le launcher) ; sinon le ciel provisoire reste. */
export function poserFond() {
    for (const nom of ['fond-launcher.webp', 'fond-launcher.jpg', 'fond-launcher.png']) {
        const relatif = `assets/images/noel/${nom}`;
        if (fs.existsSync(path.join(__dirname, relatif))) {
            const el = document.querySelector('.fond-image');
            if (el) el.style.backgroundImage = `url("${relatif}")`;
            document.body.classList.add('fond-calcule');
            return relatif;
        }
    }
    return null;
}

function cartes() {
    const zone = document.querySelector('.hn-nouveautes');
    if (!zone) return;
    zone.innerHTML = nouveautesAccueil.map((n, i) => `
        <article class="hn-carte" style="--i:${i}">
            <img src="${n.image}" alt="">
            <div><h4>${echapper(n.titre)}</h4><p>${echapper(n.texte)}</p></div>
            <button class="hn-carte-btn" ${n.aller ? `data-aller="${n.aller}"` : `data-url-ext="${echapper(n.url)}"`}>${echapper(n.bouton)}</button>
        </article>`).join('');
    zone.addEventListener('click', e => {
        const b = e.target.closest('[data-url-ext]');
        if (b && b.dataset.urlExt.startsWith('https://')) shell.openExternal(b.dataset.urlExt);
    });
}

async function personnage() {
    const zone = document.querySelector('.hn-perso');
    if (!zone) return;
    const { compte, configClient } = await compteActuel().catch(() => ({}));
    const cle = `${compte?.name || ''}|${JSON.stringify(configClient?.skins?.[String(compte?.name || '').toLowerCase()] || null)}`;
    if (!compte || zone.dataset.pour === cle) return;
    zone.dataset.pour = cle;
    const texture = await textureDuCompte(compte, configClient).catch(() => null);
    if (texture) await construirePerso(zone, texture, 8);
}

const JOURS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
let planning = null;

/** « Ce soir sur le serveur » : le vrai planning (même fichier que les notifications), rien d'inventé ; cachée s'il n'y a rien. */
async function ceSoir() {
    const zone = document.querySelector('.hn-ce-soir');
    if (!zone) return;
    if (!planning) {
        try {
            const r = await fetch(`${pkg.url}/evenements.json?t=${Date.now()}`, { cache: 'no-store' });
            planning = r.ok ? ((await r.json()).evenements || []) : [];
        } catch { planning = []; }
    }
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
    const jour = p.weekday.toUpperCase(), minute = Number(p.hour) * 60 + Number(p.minute);
    if (!JOURS.includes(jour)) return;
    const du = j => planning.filter(e => e.jour === j).map(e => {
        const [h, m] = String(e.heure).split(':').map(Number);
        return { ...e, min: h * 60 + m };
    }).sort((a, b) => a.min - b.min);
    // ce soir ; une fois la soirée finie, ceux de demain soir (toujours le vrai planning)
    let aVenir = du(jour).filter(e => e.min + 30 > minute), titre = 'Ce soir sur le serveur';
    if (!aVenir.length) { aVenir = du(JOURS[(JOURS.indexOf(jour) + 1) % 7]); titre = 'Demain soir sur le serveur'; }
    if (!aVenir.length) { zone.hidden = true; return; }
    zone.querySelector('h3').textContent = titre;
    zone.querySelector('ul').innerHTML = aVenir.slice(0, 3).map(e =>
        `<li title="${echapper(e.texte)}"><b>${echapper(String(e.heure).replace(':', ' h '))}</b><span>${echapper(e.titre)}${titre.startsWith('Ce') && e.min <= minute ? '<em>en cours</em>' : ''}</span></li>`).join('');
    zone.hidden = false;
}

export function initAccueilNoel() {
    cartes();
    ceSoir().catch(() => { });
    setInterval(() => ceSoir().catch(() => { }), 5 * 60 * 1000);
    const v = document.querySelector('.hn-version');
    if (v) v.textContent = `Launcher ${pkg.versionAffichee || pkg.version}`;
    personnage().catch(() => { });
    // changement de compte ou de skin : le personnage suit
    setInterval(() => { if (document.body.dataset.panel === 'home') personnage().catch(() => { }); }, 4000);
}
