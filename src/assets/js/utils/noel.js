/**
 * Noël 2026 (Eddy : « change le launcher complètement exprès pour Noël », « mets de la neige sur le logo et même sur le launcher »).
 * - Neige en deux couches de canvas : fine et nombreuse derrière les cartes (dans le fond), quelques gros flocons flous devant.
 *   Flocons pré-dessinés une fois (drawImage d'une petite image) : léger même sur un PC faible, environ 30 images par seconde.
 * - Neige posée sur les logos (utils/neige-logo.js), calculée à partir du dessin du logo, pas dessinée à la main.
 * - S'allume seule du 1er décembre au 6 janvier (date du PC) et s'éteint ensuite sans nouvelle version.
 * - S'arrête quand la fenêtre est cachée, pendant une partie (body.en-jeu) ou si le joueur la coupe (Paramètres > Launcher).
 *   Volontairement animée même si Windows a ses animations coupées (Eddy les a coupées, il veut quand même la neige).
 */
import { neigerLogos } from './neige-logo.js';

const CLE_NEIGE = 'pf-neige';

/** Du 1er décembre au 6 janvier inclus, en date locale. */
export function estNoel(date = new Date()) {
    const mois = date.getMonth();
    return mois === 11 || (mois === 0 && date.getDate() <= 6);
}

/** Petite phrase de saison selon le jour. */
export function ligneDeSaison(date = new Date()) {
    if (date.getMonth() === 0) return `Bonne année ${date.getFullYear()}`;
    if (date.getDate() >= 26) return 'Bonnes fêtes de fin d’année';
    return 'Joyeux Noël';
}

export function neigeActive() {
    try { return localStorage.getItem(CLE_NEIGE) !== 'non'; } catch (e) { return true; }
}

function choisirNeige(oui) {
    try { localStorage.setItem(CLE_NEIGE, oui ? 'oui' : 'non'); } catch (e) { /* réglage pour cette session seulement */ }
    document.body.classList.toggle('sans-neige', !oui);
}

function hasard(min, max) {
    return min + Math.random() * (max - min);
}

/** Un flocon pré-dessiné : rond blanc au bord doux (une seule fois, puis drawImage). */
function sprite(rayon, flou) {
    const t = Math.ceil((rayon + flou) * 2) + 2;
    const c = document.createElement('canvas');
    c.width = c.height = t;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(t / 2, t / 2, 0, t / 2, t / 2, t / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(Math.max(.05, rayon / (rayon + flou) * .7), 'rgba(250,252,255,.9)');
    g.addColorStop(1, 'rgba(240,246,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, t, t);
    return c;
}

/** Neige en canvas. avant = gros flocons flous peu nombreux (devant les cartes), sinon neige fine (derrière). */
export class Neige {
    constructor(canvas, visible, { avant = false, densite = 1 } = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.visible = visible;
        this.avant = avant;
        this.densite = densite;
        this.flocons = [];
        this.tourne = false;
        this.dernier = 0;
        this.dessine = 0;
        this.sprites = avant ? [sprite(2.6, 3.2), sprite(3.4, 4.2), sprite(4.2, 5.5)] : [sprite(.9, 1), sprite(1.4, 1.2), sprite(2, 1.6), sprite(2.6, 2)];
        this.boucle = this.boucle.bind(this);
        window.addEventListener('resize', () => { this.mesure = false; });
    }

    peutTourner() {
        return document.body.classList.contains('noel')
            && !document.body.classList.contains('sans-neige')
            && !document.body.classList.contains('en-jeu')
            && !document.hidden
            && this.visible();
    }

    taille() {
        const l = this.canvas.clientWidth || window.innerWidth;
        const h = this.canvas.clientHeight || window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        this.l = l;
        this.h = h;
        this.canvas.width = Math.round(l * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const voulu = this.avant
            ? Math.round(Math.min(18, Math.max(8, l * h / 70000)) * this.densite)
            : Math.round(Math.min(110, Math.max(40, l * h / 10000)) * this.densite);
        while (this.flocons.length < voulu) this.flocons.push(this.nouveau(true));
        this.flocons.length = voulu;
        this.mesure = true;
    }

    nouveau(partout) {
        const z = hasard(.25, 1);
        const n = this.sprites.length;
        return {
            x: hasard(-20, (this.l || 1280) + 20),
            y: partout ? hasard(-10, this.h || 720) : hasard(-40, -8),
            s: this.sprites[Math.min(n - 1, Math.floor(z * n))],
            vitesse: (this.avant ? hasard(26, 44) : hasard(12, 26)) * (.55 + z * .6),
            derive: hasard(.2, .6),
            ampleur: hasard(6, 22) * z,
            vent: hasard(4, 12),
            phase: hasard(0, Math.PI * 2),
            alpha: this.avant ? hasard(.35, .6) : hasard(.35, .85) * (.55 + .45 * z)
        };
    }

    relancer() {
        if (this.tourne || !this.peutTourner()) return;
        this.tourne = true;
        this.dernier = performance.now();
        requestAnimationFrame(this.boucle);
    }

    arreter() {
        this.tourne = false;
        if (this.ctx && this.l) this.ctx.clearRect(0, 0, this.l, this.h);
    }

    boucle(maintenant) {
        if (!this.tourne) return;
        if (!this.peutTourner()) { this.arreter(); return; }
        if (maintenant - this.dessine < 32) { requestAnimationFrame(this.boucle); return; } // ~30 images par seconde
        this.dessine = maintenant;
        if (!this.mesure) this.taille();
        const dt = Math.min((maintenant - this.dernier) / 1000, .1);
        this.dernier = maintenant;
        this.dessiner(dt, maintenant / 1000);
        requestAnimationFrame(this.boucle);
    }

    dessiner(dt, t) {
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.l, this.h);
        for (let i = 0; i < this.flocons.length; i++) {
            const f = this.flocons[i];
            f.y += f.vitesse * dt;
            f.x += f.vent * dt;
            if (f.y > this.h + 10 || f.x > this.l + 30) { this.flocons[i] = this.nouveau(false); continue; }
            const x = f.x + Math.sin(t * f.derive + f.phase) * f.ampleur;
            const bord = Math.min(1, (f.y + 12) / 70);
            const a = f.alpha * Math.max(0, bord);
            if (a <= .02) continue;
            ctx.globalAlpha = a;
            ctx.drawImage(f.s, x - f.s.width / 2, f.y - f.s.height / 2);
        }
        ctx.globalAlpha = 1;
    }
}

/** Branche les boutons du réglage « Neige » (Paramètres > Launcher). */
function brancherReglage() {
    const boite = document.querySelector('.neige-box');
    if (!boite) return;
    const oui = boite.querySelector('.neige-oui');
    const non = boite.querySelector('.neige-non');
    const afficher = () => {
        const actif = neigeActive();
        oui?.classList.toggle('neige-choisi', actif);
        non?.classList.toggle('neige-choisi', !actif);
    };
    afficher();
    boite.addEventListener('click', e => {
        if (e.target === oui) choisirNeige(true);
        else if (e.target === non) choisirNeige(false);
        else return;
        afficher();
    });
}

function canvas(classe, parent, avant = null) {
    const c = document.createElement('canvas');
    c.className = 'neige ' + classe;
    c.setAttribute('aria-hidden', 'true');
    if (avant) parent.insertBefore(c, avant); else parent.appendChild(c);
    return c;
}

/** À appeler une fois les panneaux créés. Sans effet hors saison (sauf la neige sur les logos, seulement en saison aussi). */
export function initNoel() {
    try {
        const neiges = [];
        brancherReglage();
        document.body.classList.toggle('sans-neige', !neigeActive());

        // 1) derrière les cartes, sur le ciel (toutes les pages, connexion comprise : elle est maintenant sous le même ciel)
        const fond = document.querySelector('.fond');
        if (fond) neiges.push(new Neige(canvas('neige-fond', fond, fond.querySelector('.fond-sol')), () => true));

        // 2) quelques gros flocons devant tout (sans bloquer les clics)
        neiges.push(new Neige(canvas('neige-avant', document.body), () => true, { avant: true }));

        const titre = document.querySelector('.connexion-titre'); // « Joyeux Noël », puis « Bonnes fêtes… », puis « Bonne année… »
        const verifier = () => {
            const saison = estNoel();
            if (titre && saison) titre.textContent = `${ligneDeSaison()}, dresseur !`;
            document.body.classList.toggle('noel', saison);
            document.body.classList.toggle('sans-neige', !neigeActive());
            for (const n of neiges) {
                if (n.peutTourner()) n.relancer();
                else if (n.tourne) n.arreter();
            }
        };
        verifier();
        if (estNoel()) neigerLogos();
        document.addEventListener('visibilitychange', verifier);
        document.addEventListener('click', () => setTimeout(verifier, 60));
        setInterval(verifier, 1500);
    } catch (err) {
        console.warn('Noël : décor non chargé', err);
    }
}
