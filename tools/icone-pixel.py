# -*- coding: utf-8 -*-
"""
NE SERT PLUS depuis la 3.7.28 (Eddy : « le fav est toujours dégueu, prends le même que mon panel ») : l'icône de l'application
est celle du PokéFaction Panel (PokeFaction-Panel-v29/icone.ico, le P en métal lisse, 9 tailles), copiée telle quelle dans
src/assets/images/icon/icon.ico ; icon.png est sa taille 256. NE PAS relancer ce script : il écraserait l'icône du panel.
Gardé seulement pour l'historique (versions 3.7.25 à 3.7.27) :

Icône de l'application (barre des tâches, fenêtres, raccourci, installeur, notifications) en pixel art PROPRE, CALCULÉE à partir
du logo (rien n'est dessiné à la main).
3.7.25 : première version pixel (réduction du logo + palette de 16 couleurs) : trop bruitée (« défoncée », dit Eddy).
3.7.27 : refaite proprement :
  1. on isole la face du « P » dans logo/icone-200.png (le plus grand morceau clair d'un seul tenant) et son trou (la boucle) ;
  2. la face est réduite à une petite grille (16, 24 ou 32 cases) : une case est pleine si la face en couvre la moitié ;
     le trou du P est un peu élargi avant pour rester ouvert même en 16 × 16 ; puis nettoyage (un seul morceau,
     ni pointe ni encoche d'un pixel) ;
  3. 6 couleurs seulement : contour noir d'un pixel, argent (reflet clair en haut à gauche, argent moyen en bas à droite),
     or pour le bas du P (là où le logo est doré), ombre sombre d'un pixel (le volume du logo, pas en 16 × 16) ;
  4. alpha net (0 ou 255), agrandissement au plus proche voisin, toujours d'un facteur entier :
     16 → grille 16 ; 24 → grille 24 ; 48 → grille 24 × 2 ; 32 → grille 32 ; 64, 128, 256 → grille 32 × 2, × 4, × 8.
     (Agrandir 16 → 24 ou 32 → 48 au plus proche voisin donnerait des pixels de tailles inégales : d'où la grille 24.)
Entrées BMP 32 bits (le plus compatible : Windows, rcedit d'electron-builder, NSIS).
Sorties : src/assets/images/icon/icon.ico et icon.png (256). L'icône Mac (.icns) se refait avec tools/icone-pixel-icns.js.
Usage (Python 3 + Pillow + numpy) :  python tools/icone-pixel.py
"""
import os, struct
import numpy as np
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(ICI, '..', 'src', 'assets', 'images'))
LOGO = os.path.join(SRC, 'logo', 'icone-200.png')
SORTIE = os.path.join(SRC, 'icon')

# les 6 couleurs de l'icône
NOIR = (14, 14, 18)
SOMBRE = (58, 60, 70)
BLANC = (248, 249, 252)
CLAIR = (206, 209, 217)
MOYEN = (140, 144, 156)
OR = (245, 181, 12)

QUATRE = ((1, 0), (-1, 0), (0, 1), (0, -1))


def dilater(m, k=1):
    for _ in range(k):
        d = m.copy()
        d[1:] |= m[:-1]; d[:-1] |= m[1:]; d[:, 1:] |= m[:, :-1]; d[:, :-1] |= m[:, 1:]
        m = d
    return m


def remplir(graine, dans):
    """Étend la graine dans le masque « dans » (voisins haut, bas, gauche, droite)."""
    while True:
        n = dilater(graine) & dans
        if (n == graine).all():
            return graine
        graine = n


def plus_grande_partie(m):
    """Garde le plus grand morceau d'un seul tenant."""
    reste, meilleur, taille = m.copy(), np.zeros_like(m), 0
    while reste.any():
        ys, xs = np.where(reste)
        graine = np.zeros_like(m); graine[ys[0], xs[0]] = True
        morceau = remplir(graine, m)
        if morceau.sum() > taille:
            meilleur, taille = morceau, morceau.sum()
        reste &= ~morceau
    return meilleur


def masques(logo):
    a = np.array(logo).astype(int)
    alpha, rgb = a[..., 3], a[..., :3]
    lum = (rgb * [0.3, 0.59, 0.11]).sum(-1)
    sat = rgb.max(-1) - rgb.min(-1)
    face = plus_grande_partie((alpha > 128) & (lum >= 70))  # la face claire du P (sans les reflets du volume)
    bord = np.zeros_like(face); bord[0, :] = bord[-1, :] = bord[:, 0] = bord[:, -1] = True
    dehors = remplir(bord & ~face, ~face)
    trou = plus_grande_partie(~face & ~dehors)  # la boucle du P : ni face, ni reliée à l'extérieur (sans les petits points du reflet)
    return face, trou, sat


def reduire(m, g):
    """Part de chaque case d'une grille g × g couverte par le masque (carré)."""
    h, w = m.shape
    out = np.zeros((g, g))
    for y in range(g):
        for x in range(g):
            y0, x0 = int(y * h / g), int(x * w / g)
            out[y, x] = m[y0:max(int((y + 1) * h / g), y0 + 1), x0:max(int((x + 1) * w / g), x0 + 1)].mean()
    return out


def voisins(f, y, x):
    n = f.shape[0]
    return sum(1 for dy, dx in QUATRE if 0 <= y + dy < n and 0 <= x + dx < n and f[y + dy, x + dx])


def nettoyer(f, trou):
    """Un seul morceau, pas de pointe d'un pixel, pas d'encoche d'un pixel (le trou du P reste ouvert)."""
    f = plus_grande_partie(f)
    n = f.shape[0]
    for _ in range(2):
        g = f.copy()
        for y in range(n):
            for x in range(n):
                if f[y, x] and voisins(f, y, x) <= 1:
                    g[y, x] = False
                elif not f[y, x] and not trou[y, x] and voisins(f, y, x) >= 3:
                    g[y, x] = True
        f = g
    f = plus_grande_partie(f)
    # la boucle du P sans pointe d'un pixel non plus
    bord = np.zeros_like(f); bord[0, :] = bord[-1, :] = bord[:, 0] = bord[:, -1] = True
    boucle = ~f & ~remplir(bord & ~f, ~f)
    for y, x in zip(*np.where(boucle)):
        if voisins(boucle, y, x) <= 1:
            f[y, x] = True
    return f


def icone(logo, G, ombre):
    face, trou, sat = masques(logo)
    ys, xs = np.where(face)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    cote = max(x1 - x0, y1 - y0)
    bx0, by0 = max(int((x0 + x1 - cote) / 2), 0), max(int((y0 + y1 - cote) / 2), 0)
    H, W = face.shape
    n = G - 2 - (1 if ombre else 0)  # place de la face : la grille moins le contour (et l'ombre)

    def carre(m):
        p = np.zeros((H + cote, W + cote), bool); p[:H, :W] = m
        return p[by0:by0 + cote, bx0:bx0 + cote]

    trou_large = carre(dilater(trou, max(1, int(cote / n * 0.45))))
    tg = reduire(trou_large, n) >= 0.3  # cases du trou : jamais bouchées
    f = nettoyer(reduire(carre(face) & ~trou_large, n) >= 0.5, tg)
    # chaque ligne est argent ou or selon le logo (bandes nettes, pas de taches)
    fc, dore = carre(face), carre(sat > 60)
    lignes = []
    for y in range(n):
        ya = int(y * cote / n); yb = max(int((y + 1) * cote / n), ya + 1)
        m = fc[ya:yb]
        lignes.append(bool(m.any() and dore[ya:yb][m].mean() > 0.3))

    F = np.zeros((G, G), bool); F[1:1 + n, 1:1 + n] = f
    T = np.zeros((G, G), bool); T[1:1 + n, 1:1 + n] = tg
    contour = dilater(F) & ~F
    contour |= np.roll(np.roll(F, 1, 0), 1, 1) | np.roll(np.roll(F, 1, 0), -1, 1) | np.roll(np.roll(F, -1, 0), 1, 1) | np.roll(np.roll(F, -1, 0), -1, 1)
    contour &= ~F
    img = np.zeros((G, G, 4), np.uint8)
    if ombre:  # ombre d'un pixel en bas à droite de la silhouette (face + contour)
        s = np.zeros((G, G), bool); s[1:, 1:] = (F | contour)[:-1, :-1]
        img[s] = (*SOMBRE, 255)
    img[contour] = (*NOIR, 255)
    vide = ~F
    bord = np.zeros_like(F); bord[0, :] = bord[-1, :] = bord[:, 0] = bord[:, -1] = True
    img[vide & ~remplir(bord & vide, vide)] = (*NOIR, 255)  # la boucle du P est pleine (noire), comme sur le logo
    for y, x in zip(*np.where(F)):
        ext = lambda yy, xx: not F[yy, xx] and not T[yy, xx]  # bord vers l'extérieur (pas vers le trou du P)
        if lignes[y - 1]:
            c = OR
        elif ext(y - 1, x) or ext(y, x - 1):
            c = BLANC
        elif ext(y + 1, x) or ext(y, x + 1):
            c = MOYEN
        else:
            c = CLAIR
        img[y, x] = (*c, 255)
    return Image.fromarray(img, 'RGBA')


def bmp(im):
    """Entrée d'icône BMP 32 bits (BGRA de bas en haut + masque ET)."""
    w, h = im.size
    tete = struct.pack('<IiiHHIIiiII', 40, w, h * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    px = im.load()
    lignes = b''.join(bytes(c for x in range(w) for c in (px[x, y][2], px[x, y][1], px[x, y][0], px[x, y][3])) for y in range(h - 1, -1, -1))
    pas = ((w + 31) // 32) * 4
    masque = b''
    for y in range(h - 1, -1, -1):
        bits = bytearray(pas)
        for x in range(w):
            if px[x, y][3] == 0: bits[x // 8] |= 0x80 >> (x % 8)
        masque += bytes(bits)
    return tete + lignes + masque


def ecrire_ico(chemin, images):
    entetes, donnees = b'', b''
    decalage = 6 + 16 * len(images)
    for im in images:
        d = bmp(im)
        w, h = im.size
        entetes += struct.pack('<BBBBHHII', w % 256, h % 256, 0, 0, 1, 32, len(d), decalage + len(donnees))
        donnees += d
    open(chemin, 'wb').write(struct.pack('<HHH', 0, 1, len(images)) + entetes + donnees)


if __name__ == '__main__':
    logo = Image.open(LOGO).convert('RGBA')
    grilles = {16: icone(logo, 16, False), 24: icone(logo, 24, True), 32: icone(logo, 32, True)}
    tailles = [(256, 32), (128, 32), (64, 32), (48, 24), (32, 32), (24, 24), (16, 16)]
    images = [grilles[g].resize((t, t), Image.NEAREST) for t, g in tailles]
    ecrire_ico(os.path.join(SORTIE, 'icon.ico'), images)
    images[0].save(os.path.join(SORTIE, 'icon.png'), optimize=True)
    couleurs = {tuple(c) for im in grilles.values() for c in np.array(im).reshape(-1, 4) if c[3]}
    print('icon.ico :', ', '.join(f'{t}x{t}' for t, _ in tailles), '; icon.png : 256x256 ;', len(couleurs), 'couleurs')
