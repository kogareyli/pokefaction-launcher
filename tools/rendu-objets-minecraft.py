# -*- coding: utf-8 -*-
"""
Noël 2026 (3.7.25, Eddy : « les cadeaux, mets des cadeaux carrés » ; « même pour la chaussette, le truc du sapin, trouve des
modèles de Minecraft pareil ») : calcule les images des objets de Noël du launcher à partir de VRAIS modèles et textures
Minecraft sous licence libre (rien n'est dessiné à la main) :

- cadeaux : modèle de bloc « present » du mod Festive Frenzy (MIT) et ses textures, rendu en 3D comme une icône
  d'inventaire de Minecraft (vue 30° / 225°, ombrage des faces comme le jeu, texture lue au plus proche voisin) ;
- sapin : un petit sapin en blocs (feuilles et bûche du mod Christmas Delight, MIT ; étoile de Festive Frenzy) ;
- sucre d'orge, couronne, chaussettes de Noël : les sprites 16 × 16 des mods (Festive Frenzy, Rock Your Socks Off, MIT),
  agrandis au plus proche voisin, comme dans l'inventaire du jeu.

Licences et auteurs : tools/textures-minecraft/LICENCES.txt. Sortie : src/assets/images/noel/mc/*.png
Usage (Python 3 + Pillow + numpy) :  python tools/rendu-objets-minecraft.py
"""
import json, math, os
import numpy as np
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(ICI, 'textures-minecraft')
SORTIE = os.path.normpath(os.path.join(ICI, '..', 'src', 'assets', 'images', 'noel', 'mc'))
TAILLE = 256      # image finale (carrée)
SS = 4            # suréchantillonnage (bords lisses, texels nets)


def tex(nom):
    return np.asarray(Image.open(os.path.join(TEX, nom)).convert('RGBA')).astype(np.float32) / 255.0


def rot(axe, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    if axe == 'x': return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    if axe == 'y': return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


# coins de chaque face (vus de l'extérieur : haut-gauche, haut-droit, bas-droit, bas-gauche), conventions UV de Minecraft
def coins(f, t, face):
    x0, y0, z0 = f; x1, y1, z1 = t
    return {
        'north': [(x1, y1, z0), (x0, y1, z0), (x0, y0, z0), (x1, y0, z0)],
        'south': [(x0, y1, z1), (x1, y1, z1), (x1, y0, z1), (x0, y0, z1)],
        'east':  [(x1, y1, z1), (x1, y1, z0), (x1, y0, z0), (x1, y0, z1)],
        'west':  [(x0, y1, z0), (x0, y1, z1), (x0, y0, z1), (x0, y0, z0)],
        'up':    [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)],
        'down':  [(x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0)],
    }[face]


def uv_auto(f, t, face):
    x0, y0, z0 = f; x1, y1, z1 = t
    return {'north': [16 - x1, 16 - y1, 16 - x0, 16 - y0], 'south': [x0, 16 - y1, x1, 16 - y0],
            'east': [16 - z1, 16 - y1, 16 - z0, 16 - y0], 'west': [z0, 16 - y1, z1, 16 - y0],
            'up': [x0, z0, x1, z1], 'down': [x0, 16 - z1, x1, 16 - z0]}[face]


class Rendu:
    def __init__(self, vue_x=30, vue_y=225, monde=96):
        self.R = rot('x', vue_x) @ rot('y', vue_y)
        self.N = monde * SS                     # toile de travail (unités de modèle → pixels ensuite)
        self.coul = np.zeros((self.N, self.N, 4), np.float32)
        self.prof = np.full((self.N, self.N), -1e9, np.float32)
        self.quads = []

    def element(self, f, t, faces, texture, rotation=None, decal=(0, 0, 0)):
        M = np.eye(3); o = np.zeros(3)
        if rotation and rotation.get('angle'):
            M = rot(rotation['axis'], rotation['angle']); o = np.array(rotation['origin'], float)
        for nom, fd in faces.items():
            uv = fd.get('uv') or uv_auto(f, t, nom)
            pts = [M @ (np.array(p, float) - o) + o + np.array(decal, float) for p in coins(f, t, nom)]
            r = fd.get('rotation', 0) // 90
            u0, v0, u1, v1 = uv
            tuv = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            tuv = tuv[-r:] + tuv[:-r] if r else tuv  # rotation de la texture sur la face (sens du jeu)
            self.quads.append((pts, tuv, texture))

    def sprite(self, img, centre, largeur, hauteur=None):
        """Un sprite plat tourné vers la caméra (étoile au sommet du sapin)."""
        hauteur = hauteur or largeur
        inv = self.R.T
        dx = inv @ np.array([largeur / 2, 0, 0]); dy = inv @ np.array([0, hauteur / 2, 0])
        c = np.array(centre, float)
        pts = [c - dx + dy, c + dx + dy, c + dx - dy, c - dx - dy]
        self.quads.append((pts, [(0, 0), (16, 0), (16, 16), (0, 16)], img, 1.0))

    def calculer(self):
        cx = self.N / 2
        echelle = self.N / 40.0  # 40 unités de modèle sur la toile
        for q in self.quads:
            pts, tuv, img = q[:3]
            lum_fixe = q[3] if len(q) > 3 else None
            P = np.array([self.R @ (p - np.array([8, 8, 8])) for p in pts])
            n = np.cross(P[3] - P[0], P[1] - P[0])  # normale sortante (coins vus de l'extérieur)
            if np.linalg.norm(n) < 1e-9: continue
            n /= np.linalg.norm(n)
            if n[2] <= 0 and lum_fixe is None: continue  # face tournée vers l'arrière
            # ombrage des faces comme Minecraft, d'après la normale dans le monde (avant la vue)
            nw = self.R.T @ n
            lum = lum_fixe or min(1.0, nw[0] ** 2 * 0.6 + nw[1] ** 2 * ((3 + nw[1]) / 4) + nw[2] ** 2 * 0.8)
            S = np.stack([cx + P[:, 0] * echelle, cx - P[:, 1] * echelle, P[:, 2]], 1)
            for tri in ((0, 1, 2), (0, 2, 3)):
                self.triangle(S[list(tri)], np.array([tuv[i] for i in tri], float), img, lum)

    def triangle(self, S, T, img, lum):
        xmin, xmax = int(max(0, math.floor(S[:, 0].min()))), int(min(self.N - 1, math.ceil(S[:, 0].max())))
        ymin, ymax = int(max(0, math.floor(S[:, 1].min()))), int(min(self.N - 1, math.ceil(S[:, 1].max())))
        if xmax < xmin or ymax < ymin: return
        ys, xs = np.mgrid[ymin:ymax + 1, xmin:xmax + 1].astype(np.float32) + 0.5
        (x0, y0, _), (x1, y1, _), (x2, y2, _) = S
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-9: return
        a = ((y1 - y2) * (xs - x2) + (x2 - x1) * (ys - y2)) / d
        b = ((y2 - y0) * (xs - x2) + (x0 - x2) * (ys - y2)) / d
        c = 1 - a - b
        dedans = (a >= -1e-4) & (b >= -1e-4) & (c >= -1e-4)
        if not dedans.any(): return
        z = a * S[0, 2] + b * S[1, 2] + c * S[2, 2]
        u = (a * T[0, 0] + b * T[1, 0] + c * T[2, 0]) / 16.0
        v = (a * T[0, 1] + b * T[1, 1] + c * T[2, 1]) / 16.0
        h, w = img.shape[:2]
        tx = np.clip((u * w).astype(int), 0, w - 1); ty = np.clip((v * h).astype(int), 0, h - 1)  # plus proche voisin
        px = img[ty, tx]
        zone = self.prof[ymin:ymax + 1, xmin:xmax + 1]
        ok = dedans & (px[..., 3] > 0.5) & (z > zone)
        zone[ok] = z[ok]
        col = self.coul[ymin:ymax + 1, xmin:xmax + 1]
        rgb = px[..., :3] * lum
        col[ok] = np.concatenate([rgb[ok], np.ones((ok.sum(), 1), np.float32)], 1)

    def image(self, marge=0.06):
        self.calculer()
        im = Image.fromarray((self.coul * 255).round().astype(np.uint8), 'RGBA')
        return cadrer(im, marge, Image.LANCZOS if SS > 1 else Image.NEAREST)


def cadrer(im, marge, filtre):
    """Recadre sur l'objet, centre dans un carré TAILLE × TAILLE (en bas, posé au sol)."""
    boite = im.getbbox()
    im = im.crop(boite)
    w, h = im.size
    utile = int(TAILLE * (1 - 2 * marge))
    k = utile / max(w, h)
    im = im.resize((max(1, round(w * k)), max(1, round(h * k))), filtre)
    toile = Image.new('RGBA', (TAILLE, TAILLE), (0, 0, 0, 0))
    toile.alpha_composite(im, ((TAILLE - im.size[0]) // 2, TAILLE - int(TAILLE * marge) - im.size[1]))
    return toile


def cadeau(couleur, vue_y=225):
    modele = json.load(open(os.path.join(TEX, 'festive_frenzy_present_model.json'), encoding='utf8'))
    t = tex(f'festive_frenzy_{couleur}_present.png')
    r = Rendu(vue_y=vue_y)
    for e in modele['elements']:
        r.element(e['from'], e['to'], e['faces'], t, e.get('rotation'))
    return r.image()


def sapin():
    """Petit sapin en blocs (comme on en construit dans le jeu) : bûche, étages de feuilles, étoile au sommet."""
    feuilles, buche, buche_haut = tex('christmas_delight_cinnamon_leaves.png'), tex('christmas_delight_cinnamon_log.png'), tex('christmas_delight_cinnamon_log_top.png')
    r = Rendu()
    s = 4.0  # un bloc = 4 unités, le sapin tient dans la toile
    cubes = [(0, 0, 0, 'buche')]
    for y, rayon in [(1, 2), (2, 1), (3, 1), (4, 0), (5, 0)]:
        for x in range(-rayon, rayon + 1):
            for z in range(-rayon, rayon + 1):
                if rayon == 2 and abs(x) == 2 and abs(z) == 2: continue  # coins arrondis, comme un sapin du jeu
                cubes.append((x, y, z, 'feuilles'))
    for x, y, z, sorte in cubes:
        f = (8 + x * s - s / 2, y * s - 6, 8 + z * s - s / 2); t = (f[0] + s, f[1] + s, f[2] + s)
        if sorte == 'buche':
            faces = {k: {'uv': [0, 0, 16, 16]} for k in ('north', 'south', 'east', 'west')}
            r.element(f, t, faces, buche)
            r.element(f, t, {'up': {'uv': [0, 0, 16, 16]}, 'down': {'uv': [0, 0, 16, 16]}}, buche_haut)
        else:
            r.element(f, t, {k: {'uv': [0, 0, 16, 16]} for k in ('north', 'south', 'east', 'west', 'up', 'down')}, feuilles)
    r.sprite(tex('festive_frenzy_star_decoration.png'), (8, 6 * s - 6 + 2.6, 8), 6.5)
    return r.image()


def sprite_plat(nom):
    im = Image.open(os.path.join(TEX, nom)).convert('RGBA')
    im = im.crop(im.getbbox())
    w, h = im.size
    k = max(1, int(TAILLE * 0.88) // max(w, h))  # facteur entier : chaque pixel du jeu reste un carré net
    im = im.resize((w * k, h * k), Image.NEAREST)
    toile = Image.new('RGBA', (TAILLE, TAILLE), (0, 0, 0, 0))
    toile.alpha_composite(im, ((TAILLE - im.size[0]) // 2, (TAILLE - im.size[1]) // 2))
    return toile


if __name__ == '__main__':
    os.makedirs(SORTIE, exist_ok=True)
    sorties = {
        'cadeau-rouge.png': lambda: cadeau('red'),
        'cadeau-vert.png': lambda: cadeau('green', 135),
        'cadeau-blanc.png': lambda: cadeau('white', 225),
        'cadeau-or.png': lambda: cadeau('golden', 135),
        'cadeau-bleu.png': lambda: cadeau('blue', 225),
        'sapin.png': sapin,
        'sucre-orge.png': lambda: sprite_plat('festive_frenzy_red_candy_cane.png'),
        'couronne.png': lambda: sprite_plat('festive_frenzy_wreath.png'),
        'chaussettes.png': lambda: sprite_plat('rock_your_socks_off_christmas_socks.png'),
    }
    for nom, f in sorties.items():
        f().save(os.path.join(SORTIE, nom), optimize=True)
        print('écrit', nom)
