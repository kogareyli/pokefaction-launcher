# -*- coding: utf-8 -*-
"""
3.7.25 (Eddy : « le favicon dans la barre en bas sur Windows c'est nul, pixélise-le aussi ») : l'icône de l'application
(barre des tâches, fenêtres, raccourci, installeur, icône près de l'horloge, notifications) en pixel art, CALCULÉE à partir du
logo existant (rien n'est dessiné) :
  1. le « P » du logo (logo/icone-200.png, le même que l'ancienne icône) est réduit à une grille de 16, 24 ou 32 pixels,
     au plus proche voisin (les couleurs franches du logo restent : argent, or, noir) ;
  2. nettoyage : transparence tout ou rien (plus de bords flous), palette de 16 couleurs prises dans le logo, sans tramage,
     contour sombre d'un pixel comme celui du logo ;
  3. agrandissement au plus proche voisin (facteur entier) : chaque pixel reste un carré net.
Tailles de l'.ico : 16 (grille 16), 24 et 48 (grille 24), 32, 64, 128, 256 (grille 32). Entrées BMP 32 bits comme l'ancienne
icône (le plus compatible : Windows, rcedit d'electron-builder, NSIS).
Sorties : src/assets/images/icon/icon.ico et icon.png (256). L'icône Mac (.icns) se refait avec tools/icone-pixel-icns.js.
Usage (Python 3 + Pillow) :  python tools/icone-pixel.py
"""
import os, struct
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(ICI, '..', 'src', 'assets', 'images'))
LOGO = os.path.join(SRC, 'logo', 'icone-200.png')
SORTIE = os.path.join(SRC, 'icon')


def carre(im):
    """Recadre sur le logo et le centre dans un carré (petite marge)."""
    boite = im.getbbox()
    im = im.crop(boite)
    w, h = im.size
    c = int(max(w, h) * 1.04)
    toile = Image.new('RGBA', (c, c), (0, 0, 0, 0))
    toile.alpha_composite(im, ((c - w) // 2, (c - h) // 2))
    return toile


def pixeliser(logo, grille, couleurs=16):
    """Réduction au plus proche voisin (couleurs franches du logo : argent, or, noir), puis nettoyage."""
    couverture = logo.split()[3].resize((grille, grille), Image.BOX).load()          # part de logo dans chaque case
    proche = logo.resize((grille, grille), Image.NEAREST).convert('RGB').load()      # couleur au centre de la case
    moyenne = logo.convert('RGBa').resize((grille, grille), Image.BOX).convert('RGBA').convert('RGB').load()
    out = Image.new('RGBA', (grille, grille), (0, 0, 0, 0))
    po = out.load()
    for y in range(grille):
        for x in range(grille):
            if couverture[x, y] >= 128:  # transparence tout ou rien
                c = proche[x, y]
                if sum(c) < 60: c = moyenne[x, y]  # centre tombé dans l'ombre douce du logo : moyenne de la case
                po[x, y] = (*c, 255)
    # palette de 16 couleurs tirée du logo lui-même (pixels bien opaques), sans tramage
    plein = Image.new('RGB', logo.size, (0, 0, 0))
    plein.paste(logo, mask=logo.split()[3].point(lambda a: 255 if a > 200 else 0))
    palette = plein.quantize(colors=couleurs, method=Image.Quantize.MAXCOVERAGE, kmeans=4)
    rgb = out.convert('RGB').quantize(palette=palette, dither=Image.Dither.NONE).convert('RGB')
    rgb.putalpha(out.split()[3])
    # contour d'un pixel, sombre comme celui du logo : silhouette nette, lisible même en 16 × 16
    po = rgb.load()
    plein_a = [[po[x, y][3] for x in range(grille)] for y in range(grille)]
    for y in range(grille):
        for x in range(grille):
            if plein_a[y][x] and any(not (0 <= x + dx < grille and 0 <= y + dy < grille) or not plein_a[y + dy][x + dx]
                                     for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                po[x, y] = (22, 20, 18, 255)
    return rgb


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
    logo = carre(Image.open(LOGO).convert('RGBA'))
    grilles = {g: pixeliser(logo, g) for g in (16, 24, 32)}
    tailles = [(256, 32), (128, 32), (64, 32), (48, 24), (32, 32), (24, 24), (16, 16)]
    images = [grilles[g].resize((t, t), Image.NEAREST) for t, g in tailles]
    ecrire_ico(os.path.join(SORTIE, 'icon.ico'), images)
    images[0].save(os.path.join(SORTIE, 'icon.png'), optimize=True)
    print('icon.ico :', ', '.join(f'{t}×{t}' for t, _ in tailles), '; icon.png : 256×256')
