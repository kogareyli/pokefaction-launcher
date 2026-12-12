// 3.7.25, refaite en 3.7.27 : icône Mac (.icns) depuis l'icône pixel art (icon.png 256, calculée par tools/icone-pixel.py),
// au plus proche voisin pour garder les pixels nets.   Usage : node tools/icone-pixel-icns.js
const fs = require('fs');
const path = require('path');
const png2icons = require('png2icons');
const dossier = path.join(__dirname, '..', 'src', 'assets', 'images', 'icon');
const icns = png2icons.createICNS(fs.readFileSync(path.join(dossier, 'icon.png')), png2icons.NEAREST_NEIGHBOR, 0);
if (!icns) throw new Error('icns non créé');
fs.writeFileSync(path.join(dossier, 'icon.icns'), icns);
console.log('icon.icns :', icns.length, 'octets');
