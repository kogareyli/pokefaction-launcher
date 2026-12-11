/**
 * Noël 2026 (Eddy : « mets de la neige sur le logo ») : de la neige posée sur le dessus du logo, CALCULÉE à partir de l'image
 * (rien n'est dessiné à la main) : on cherche, colonne par colonne, chaque endroit où le logo commence sous du vide (le dessus
 * des lettres, du dragon…), et on y pose une couche de neige d'épaisseur douce et irrégulière, avec un peu d'ombre bleutée dessous.
 * Calculé une fois par taille d'affichage (canvas posé par-dessus l'image), rien ne tourne ensuite.
 *
 * Usage : un élément .neige-sur qui contient une <img> ; neigerLogos() les traite tous (et ceux ajoutés plus tard avec neigerLogo).
 */

function bruit(x, graine) {
    // somme de sinus : irrégulier mais doux, le même à chaque calcul
    return Math.sin(x * .19 + graine) * .45 + Math.sin(x * .071 + graine * 2.3) * .35 + Math.sin(x * .43 + graine * .7) * .2;
}

/** Pose la neige sur une image (déjà chargée). */
export function neigerLogo(conteneur) {
    const img = conteneur.querySelector('img');
    if (!img) return;
    const faire = () => {
        const l = Math.round(img.clientWidth), h = Math.round(img.clientHeight);
        if (l < 8 || h < 8 || !img.naturalWidth) return;
        const cle = `${l}x${h}`;
        if (conteneur.dataset.neige === cle) return;
        conteneur.dataset.neige = cle;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const marge = Math.ceil(Math.max(4, l * .03)); // place au-dessus de l'image pour la neige qui dépasse
        const L = Math.round(l * dpr), H = Math.round(h * dpr), M = Math.round(marge * dpr);

        // l'image à la taille affichée, pour lire où elle est opaque
        const lecture = document.createElement('canvas');
        lecture.width = L; lecture.height = H;
        const lc = lecture.getContext('2d', { willReadFrequently: true });
        lc.drawImage(img, 0, 0, L, H);
        let alpha;
        try { alpha = lc.getImageData(0, 0, L, H).data; } catch (e) { return; } // image d'une autre origine : pas de neige

        let c = conteneur.querySelector('canvas.neige-logo');
        if (!c) {
            c = document.createElement('canvas');
            c.className = 'neige-logo';
            c.setAttribute('aria-hidden', 'true');
            conteneur.appendChild(c);
        }
        c.width = L; c.height = H + M;
        c.style.width = `${l}px`;
        c.style.height = `${h + marge}px`;
        c.style.left = `${img.offsetLeft}px`;
        c.style.top = `${img.offsetTop - marge}px`;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, L, H + M);

        const opaque = (x, y) => y >= 0 && y < H && alpha[(y * L + x) * 4 + 3] > 150;
        const epaisseurMax = Math.max(2.2 * dpr, l * dpr * .022);
        const vide = Math.max(3, Math.round(epaisseurMax * .9)); // pixels vides au-dessus pour compter comme « dessus »
        const graine = (l % 17) + 3;
        const couches = []; // [x, y, épaisseur]
        for (let x = 0; x < L; x++) {
            let videAuDessus = vide;
            for (let y = 0; y < H; y++) {
                if (opaque(x, y)) {
                    if (videAuDessus >= vide) {
                        // un dessus plat ou presque : la pente compte (la neige ne tient pas sur un mur)
                        let pente = 0;
                        for (const dx of [-3, 3]) {
                            const xx = Math.min(L - 1, Math.max(0, x + dx));
                            let yy = y;
                            while (yy > 0 && opaque(xx, yy - 1)) yy--;
                            while (yy < H && !opaque(xx, yy)) yy++;
                            pente = Math.max(pente, Math.abs(yy - y) / 3);
                        }
                        if (pente < 1.6) {
                            const n = .62 + .38 * bruit(x / dpr, graine);
                            couches.push([x, y, epaisseurMax * n * (1 - pente / 2.2)]);
                        }
                    }
                    videAuDessus = 0;
                } else videAuDessus++;
            }
        }
        // ombre bleutée puis neige, colonne par colonne (1 px de large : la forme suit le logo)
        ctx.fillStyle = 'rgba(70,100,150,.38)';
        for (const [x, y, e] of couches) ctx.fillRect(x, M + y - e * .15, 1, e * .55 + dpr);
        ctx.fillStyle = 'rgba(248,251,255,.97)';
        for (const [x, y, e] of couches) ctx.fillRect(x, M + y - e * .78, 1, e);
        ctx.fillStyle = 'rgba(255,255,255,1)';
        for (const [x, y, e] of couches) ctx.fillRect(x, M + y - e * .78, 1, Math.max(1, e * .3));
        // bord arrondi : un léger flou de la couche
        try {
            const copie = document.createElement('canvas');
            copie.width = L; copie.height = H + M;
            copie.getContext('2d').drawImage(c, 0, 0);
            ctx.clearRect(0, 0, L, H + M);
            ctx.filter = `blur(${(.55 * dpr).toFixed(2)}px)`;
            ctx.drawImage(copie, 0, 0);
            ctx.filter = 'none';
        } catch (e) { /* sans flou : tant pis */ }
        // quelques paillettes d'or dans la neige (petite touche dorée, toujours aux mêmes endroits)
        if (couches.length > 40) {
            const pas = Math.max(1, Math.floor(couches.length / Math.max(3, Math.round(l / 38))));
            const r = Math.max(1, dpr * (l > 120 ? 1.1 : .8));
            for (let i = Math.floor(pas / 2); i < couches.length; i += pas) {
                const [x, y, e] = couches[(i * 7919) % couches.length];
                if (e < epaisseurMax * .55) continue;
                ctx.fillStyle = 'rgba(245,181,12,.95)';
                ctx.beginPath(); ctx.arc(x, M + y - e * .45, r, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = 'rgba(255,236,170,.9)';
                ctx.fillRect(x - r * .25, M + y - e * .45 - r * .25, r * .5, r * .5);
            }
        }
    };
    if (img.complete && img.naturalWidth) faire(); else img.addEventListener('load', faire, { once: true });
    if (!conteneur.dataset.neigeSuivi) {
        conteneur.dataset.neigeSuivi = '1';
        try { new ResizeObserver(() => requestAnimationFrame(faire)).observe(img); } catch (e) { window.addEventListener('resize', faire); }
    }
}

export function neigerLogos(racine = document) {
    racine.querySelectorAll('.neige-sur').forEach(neigerLogo);
}
