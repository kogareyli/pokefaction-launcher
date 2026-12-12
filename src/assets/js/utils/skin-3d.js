/**
 * 3.7.25 (Eddy : « dans Profil, fais qu'on puisse bouger notre skin, le tourner ») : le skin du joueur en vraie 3D, qu'on fait
 * tourner en le faisant glisser à la souris (skinview3d, licence MIT, copié dans assets/js/vendor : rien n'est téléchargé).
 * Quand on ne le touche pas, il respire et balance doucement les bras (animation « au repos » de skinview3d).
 * La texture est la même qu'avant (perso3d.textureDuCompte : skin choisi, sinon celui du compte, sinon celui du pseudo).
 * Sans WebGL (vieille carte graphique) : rend false, et la page garde le personnage CSS d'avant (perso3d.construirePerso).
 * Le dessin s'arrête dès que la page Profil n'est plus affichée ou qu'une partie est lancée : rien ne tourne pour rien.
 */
let bibliotheque = null;
let vue = null;

function skinview3d() {
    // chargée seulement à la première ouverture du Profil (le chemin part du dossier de launcher.html, comme les autres require)
    if (!bibliotheque) bibliotheque = require('./assets/js/vendor/skinview3d.bundle.js');
    return bibliotheque;
}

function suivreLaPage() {
    const maj = () => {
        if (!vue) return;
        const b = document.body;
        vue.renderPaused = !(b.dataset.panel === 'profil' && !b.classList.contains('en-jeu') && document.visibilityState === 'visible');
    };
    new MutationObserver(maj).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-panel'] });
    document.addEventListener('visibilitychange', maj);
    maj();
}

/** Met le skin (data URL) dans « zone » en 3D. Rend true si la vue 3D marche, false sinon. */
export async function visionneuse3D(zone, texture, largeur = 300, hauteur = 330) {
    if (!zone || !texture) return false;
    try {
        const sv = skinview3d();
        if (!vue) {
            const canvas = document.createElement('canvas');
            canvas.className = 'pp-skin-3d';
            canvas.title = 'Fais glisser pour tourner ton personnage';
            vue = new sv.SkinViewer({ canvas, width: largeur, height: hauteur, pixelRatio: Math.min(2, window.devicePixelRatio || 1) });
            vue.fov = 38;
            vue.zoom = 0.86;
            vue.controls.enableRotate = true;  // glisser à la souris : tourner
            vue.controls.enableZoom = false;   // la molette fait défiler la page, pas le personnage
            vue.controls.enablePan = false;
            vue.controls.minPolarAngle = Math.PI * 0.32; // pas trop par-dessus ni par-dessous
            vue.controls.maxPolarAngle = Math.PI * 0.62;
            vue.camera.position.set(-0.5, 0.12, 1); // de trois quarts, comme avant (la caméra tourne autour du joueur)
            vue.adjustCameraDistance();
            vue.controls.update();
            vue.animation = new sv.IdleAnimation();
            vue.animation.speed = 0.7;
            suivreLaPage();
        }
        await vue.loadSkin(texture); // modèle bras fins ou normal : détecté depuis la texture
        if (vue.canvas.parentNode !== zone) zone.replaceChildren(vue.canvas);
        return true;
    } catch (e) {
        console.warn('[Profil] vue 3D du skin indisponible, personnage CSS gardé :', e?.message || e);
        return false;
    }
}
