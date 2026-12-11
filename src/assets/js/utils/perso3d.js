/**
 * Noël 2026 (image de référence d'Eddy : « un grand personnage, le skin du joueur, au centre ») : le skin du joueur en volume,
 * construit en CSS 3D à partir de SA texture de skin (6 faces par morceau, 2e couche comprise), légèrement tourné.
 * Rien n'est dessiné : chaque face est un morceau de la texture du skin. Pas de WebGL, pas de calcul en boucle.
 * Skin : celui choisi dans « Mon skin » (pseudo copié ou lien), sinon celui du compte Microsoft, sinon celui du pseudo.
 */
const nodeFetch = require('node-fetch');
const pkg = require('../package.json');

const cache = new Map();

async function enDataUrl(url) {
    if (cache.has(url)) return cache.get(url);
    const r = await nodeFetch(url, { headers: { 'User-Agent': `PokeFaction-Launcher/${pkg.version}` }, timeout: 12000 });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = 'data:image/png;base64,' + Buffer.from(await r.arrayBuffer()).toString('base64');
    cache.set(url, d);
    return d;
}

function charger(src) {
    return new Promise((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => non(new Error('skin illisible')); i.src = src; });
}

/** La texture du skin du compte (data URL), ou null. */
export async function textureDuCompte(compte, configClient) {
    if (!compte) return null;
    const choix = configClient?.skins?.[String(compte.name || '').toLowerCase()];
    try {
        if (choix?.type === 'mojang' && choix.valeur) return await enDataUrl(`https://mc-heads.net/skin/${encodeURIComponent(choix.valeur)}`);
        if (choix?.type === 'web' && /^https:\/\//.test(choix.valeur || '')) return await enDataUrl(choix.valeur);
    } catch (e) { console.warn('[Perso] skin choisi indisponible', e.message); }
    const b64 = compte?.profile?.skins?.[0]?.base64;
    if (b64) return b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`;
    try { return await enDataUrl(`https://mc-heads.net/skin/${encodeURIComponent(compte.name)}`); } catch (e) { return null; }
}

// Morceaux du personnage (en pixels de skin) : taille [l, h, p], position du centre [x, y], faces UV et 2e couche
function morceaux(img, fin) {
    const nouveau = img.height === 64;
    const b = fin ? 3 : 4;
    const bras = (u, v) => ({ haut: [u + 4, v, b, 4], bas: [u + 4 + b, v, b, 4], droite: [u, v + 4, 4, 12], devant: [u + 4, v + 4, b, 12], gauche: [u + 4 + b, v + 4, 4, 12], dos: [u + 8 + b, v + 4, b, 12] });
    const boite = (u, v, l, h, p) => ({ haut: [u + p, v, l, p], bas: [u + p + l, v, l, p], droite: [u, v + p, p, h], devant: [u + p, v + p, l, h], gauche: [u + p + l, v + p, p, h], dos: [u + 2 * p + l, v + p, l, h] });
    const m = [
        { nom: 'tete', taille: [8, 8, 8], centre: [0, -12], uv: boite(0, 0, 8, 8, 8), uv2: boite(32, 0, 8, 8, 8), gonfle: 1.13 },
        { nom: 'corps', taille: [8, 12, 4], centre: [0, -2], uv: boite(16, 16, 8, 12, 4), uv2: nouveau ? boite(16, 32, 8, 12, 4) : null, gonfle: 1.08 },
        { nom: 'bras-d', taille: [b, 12, 4], centre: [-(4 + b / 2), -2], uv: bras(40, 16), uv2: nouveau ? bras(40, 32) : null, gonfle: 1.1 },
        { nom: 'bras-g', taille: [b, 12, 4], centre: [4 + b / 2, -2], uv: nouveau ? bras(32, 48) : bras(40, 16), uv2: nouveau ? bras(48, 48) : null, gonfle: 1.1, miroir: !nouveau },
        { nom: 'jambe-d', taille: [4, 12, 4], centre: [-2, 10], uv: boite(0, 16, 4, 12, 4), uv2: nouveau ? boite(0, 32, 4, 12, 4) : null, gonfle: 1.08 },
        { nom: 'jambe-g', taille: [4, 12, 4], centre: [2, 10], uv: nouveau ? boite(16, 48, 4, 12, 4) : boite(0, 16, 4, 12, 4), uv2: nouveau ? boite(0, 48, 4, 12, 4) : null, gonfle: 1.08, miroir: !nouveau },
    ];
    return m;
}

function bras_fins(img) {
    if (img.height !== 64) return false;
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const d = x.getImageData(54, 20, 2, 12).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return false;
    return true;
}

/**
 * Construit le personnage dans « zone ». echelle = taille d'un pixel de skin à l'écran.
 * Rend l'élément créé (ou null si la texture est illisible).
 */
export async function construirePerso(zone, texture, echelle = 9) {
    if (!zone || !texture) return null;
    let img;
    try { img = await charger(texture); } catch (e) { return null; }
    const fin = bras_fins(img);
    const s = echelle;
    const perso = document.createElement('div');
    perso.className = 'perso3d';
    perso.style.setProperty('--s', `${s}px`);
    // la texture une seule fois, en variable CSS (dans un attribut style="…", les guillemets de url("…") cassaient tout)
    perso.style.setProperty('--tex', `url("${texture}")`);
    const tourne = document.createElement('div');
    tourne.className = 'perso3d-tourne';
    perso.appendChild(tourne);
    const faces = (uv, [l, h, p], gonfle, miroir) => {
        const k = gonfle || 1;
        const L = l * s * k, H = h * s * k, P = p * s * k;
        const def = {
            devant: [L, H, `translateZ(${P / 2}px)`],
            dos: [L, H, `rotateY(180deg) translateZ(${P / 2}px)`],
            droite: [P, H, `rotateY(-90deg) translateZ(${L / 2}px)`],
            gauche: [P, H, `rotateY(90deg) translateZ(${L / 2}px)`],
            haut: [L, P, `rotateX(90deg) translateZ(${H / 2}px)`],
            bas: [L, P, `rotateX(-90deg) translateZ(${H / 2}px)`],
        };
        let html = '';
        for (const [f, [fl, fh, t]] of Object.entries(def)) {
            const zoneUv = uv[miroir && f === 'droite' ? 'gauche' : miroir && f === 'gauche' ? 'droite' : f];
            if (!zoneUv) continue;
            const [u, v, uw, vh] = zoneUv;
            const sx = fl / uw, sy = fh / vh; // échelle exacte de ce morceau (gonflé pour la 2e couche)
            html += `<i class="pf3-face pf3-${f}" style="width:${fl}px;height:${fh}px;margin:${-fh / 2}px 0 0 ${-fl / 2}px;` +
                `transform:${t}${miroir ? ' scaleX(-1)' : ''};background-image:var(--tex);background-size:${64 * sx}px ${img.height * sy}px;` +
                `background-position:${-u * sx}px ${-v * sy}px"></i>`;
        }
        return html;
    };
    for (const m of morceaux(img, fin)) {
        const el = document.createElement('div');
        el.className = `pf3-morceau pf3-${m.nom}`;
        el.style.transform = `translate3d(${m.centre[0] * s}px, ${m.centre[1] * s}px, 0)`;
        el.innerHTML = faces(m.uv, m.taille, 1, m.miroir) + (m.uv2 ? `<div class="pf3-couche">${faces(m.uv2, m.taille, m.gonfle, m.miroir)}</div>` : '');
        tourne.appendChild(el);
    }
    zone.replaceChildren(perso);
    return perso;
}
