/**
 * Saison de Noël (v51, Eddy : « tout en mode Noël »), sobre : neige fine et lente, une petite ligne de saison sous Jouer,
 * une fine guirlande dorée en haut de l'accueil. S'allume seule du 1er décembre au 6 janvier (date du PC)
 * et s'éteint seule ensuite, sans nouvelle version (vérifié aussi pendant que le launcher reste ouvert).
 * La neige s'arrête quand la fenêtre est cachée, pendant une partie (body.en-jeu) ou si le joueur la coupe
 * (Paramètres > Launcher > Neige, activée par défaut). Volontairement animée même si Windows a ses animations coupées.
 */

const CLE_NEIGE = 'pf-neige';

/** Du 1er décembre au 6 janvier inclus, en date locale. */
export function estNoel(date = new Date()) {
    const mois = date.getMonth();
    return mois === 11 || (mois === 0 && date.getDate() <= 6);
}

/** Petite ligne de saison selon le jour. */
export function ligneDeSaison(date = new Date()) {
    if (date.getMonth() === 0) return `Bonne année ${date.getFullYear()}`;
    if (date.getDate() >= 26) return 'Bonnes fêtes de fin d’année';
    return 'Joyeux Noël';
}

export function neigeActive() {
    try { return localStorage.getItem(CLE_NEIGE) !== 'non'; } catch (e) { return true; }
}

function choisirNeige(oui) {
    try { localStorage.setItem(CLE_NEIGE, oui ? 'oui' : 'non'); } catch (e) { /* stockage indisponible : réglage pour cette session seulement */ }
    document.body.classList.toggle('sans-neige', !oui);
}

function hasard(min, max) {
    return min + Math.random() * (max - min);
}

/** Neige en canvas : de petits ronds blancs semi-transparents, peu nombreux, environ 30 images par seconde. */
class Neige {
    constructor(canvas, visible, guirlande = false) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.visible = visible;
        this.guirlande = guirlande;
        this.flocons = [];
        this.tourne = false;
        this.dernier = 0;
        this.dessine = 0;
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
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.l = l;
        this.h = h;
        this.canvas.width = Math.round(l * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const voulu = Math.round(Math.min(80, Math.max(30, l * h / 15000)));
        while (this.flocons.length < voulu) this.flocons.push(this.nouveau(true));
        this.flocons.length = voulu;
        this.mesure = true;
    }

    nouveau(partout) {
        const z = hasard(.3, 1);
        return {
            x: hasard(0, this.l || 1280),
            y: partout ? hasard(-10, this.h || 720) : hasard(-30, -6),
            r: .7 + 1.7 * z,
            vitesse: hasard(10, 22) * (.5 + z),     // pixels par seconde : lent
            derive: hasard(.25, .7),
            ampleur: hasard(6, 18) * z,
            phase: hasard(0, Math.PI * 2),
            alpha: hasard(.3, .7) * (.6 + .4 * z)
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
        // ~30 images par seconde suffisent pour une neige lente
        if (maintenant - this.dessine < 32) { requestAnimationFrame(this.boucle); return; }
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
        if (this.guirlande) this.dessinerGuirlande(ctx);

        for (let i = 0; i < this.flocons.length; i++) {
            const f = this.flocons[i];
            f.y += f.vitesse * dt;
            if (f.y > this.h + 8) { this.flocons[i] = this.nouveau(false); continue; }
            const x = f.x + Math.sin(t * f.derive + f.phase) * f.ampleur;
            // apparition douce en haut, disparition douce en bas
            const bord = Math.min(1, (f.y + 10) / 80, (this.h - f.y) / 90);
            const a = f.alpha * Math.max(0, bord);
            if (a <= .02) continue;
            ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    /** Fine guirlande en haut : un fil doré qui pend en arcs, de petites perles or et blanches, fixe (pas de clignotement). */
    dessinerGuirlande(ctx) {
        const pas = 170;
        const creux = 13;
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(245,181,12,.30)';
        ctx.beginPath();
        for (let x0 = -pas / 2; x0 < this.l + pas; x0 += pas) {
            ctx.moveTo(x0, 2);
            ctx.quadraticCurveTo(x0 + pas / 2, 2 + creux * 2, x0 + pas, 2);
        }
        ctx.stroke();
        // perles le long de chaque arc
        let n = 0;
        for (let x0 = -pas / 2; x0 < this.l + pas; x0 += pas) {
            for (let k = 1; k < 6; k++) {
                const u = k / 6;
                const x = x0 + pas * u;
                const y = 2 + creux * 2 * 2 * u * (1 - u) + 2.2;
                ctx.fillStyle = (n++ % 2) ? 'rgba(242,242,240,.42)' : 'rgba(245,181,12,.55)';
                ctx.beginPath();
                ctx.arc(x, y, 1.6, 0, Math.PI * 2);
                ctx.fill();
            }
        }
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

/** À appeler une fois les panneaux créés. Sans effet hors saison. */
export function initNoel() {
    try {
        const neiges = [];
        brancherReglage();
        document.body.classList.toggle('sans-neige', !neigeActive());

        // 1) derrière le panneau Paramètres (le fond du launcher)
        const fond = document.querySelector('.fond');
        if (fond) {
            const c = document.createElement('canvas');
            c.className = 'neige neige-fond';
            c.setAttribute('aria-hidden', 'true');
            fond.appendChild(c);
            neiges.push(new Neige(c, () => !document.querySelector('.panel.home.active, .panel.login.active')));
        }

        // 2) sur la connexion : par-dessus la photo, sous le logo et la carte de connexion
        const photo = document.querySelector('.panel.login .connexion-fond');
        if (photo) {
            const c = document.createElement('canvas');
            c.className = 'neige neige-connexion';
            c.setAttribute('aria-hidden', 'true');
            photo.after(c);
            neiges.push(new Neige(c, () => !!document.querySelector('.panel.login.active')));
        }

        // 3) sur l'accueil : par-dessus les images du diaporama, sous le logo, Jouer et les vignettes
        const accueil = document.querySelector('.panel.home .accueil');
        if (accueil) {
            const c = document.createElement('canvas');
            c.className = 'neige neige-accueil';
            c.setAttribute('aria-hidden', 'true');
            accueil.appendChild(c);
            neiges.push(new Neige(c, () => !!document.querySelector('.panel.home.active'), true));

            const haut = accueil.querySelector('.accueil-haut');
            const jouer = haut?.querySelector('.play-elements');
            if (haut && jouer) {
                const ligne = document.createElement('div');
                ligne.className = 'noel-ligne';
                haut.insertBefore(ligne, jouer.nextSibling);
            }
        }

        const verifier = () => {
            const saison = estNoel();
            document.body.classList.toggle('noel', saison);
            document.body.classList.toggle('sans-neige', !neigeActive());
            const ligne = document.querySelector('.noel-ligne');
            if (ligne && saison) {
                const texte = ligneDeSaison();
                if (ligne.textContent !== texte) ligne.textContent = texte;
            }
            for (const n of neiges) {
                if (n.peutTourner()) n.relancer();
                else if (n.tourne) n.arreter();
            }
        };
        verifier();
        document.addEventListener('visibilitychange', verifier);
        // après un clic (changement de panneau, réglage « Neige »), sans attendre la vérification suivante
        document.addEventListener('click', () => setTimeout(verifier, 60));
        // reprise après une partie, changement de panneau, réglage, et fin de saison si le launcher reste ouvert
        setInterval(verifier, 1500);
    } catch (err) {
        console.warn('Noël : décor non chargé', err);
    }
}
