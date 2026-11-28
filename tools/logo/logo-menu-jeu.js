// 28/11 : logo du menu du jeu (textures/gui/logo.png du mod) refait depuis le gros logo, même taille d'image.
const { Jimp } = require('jimp'); const path = require('path');
(async () => {
  const g = process.argv[2];
  const a = await Jimp.read(g); const w = a.bitmap.width, h = a.bitmap.height;
  const l = await Jimp.read(path.join(__dirname, 'logo-officiel.png'));
  const r = Math.min(w / l.bitmap.width, h / l.bitmap.height);
  l.resize({ w: Math.max(1, Math.round(l.bitmap.width * r)), h: Math.max(1, Math.round(l.bitmap.height * r)) });
  const c = new Jimp({ width: w, height: h, color: 0x00000000 });
  c.composite(l, Math.round((w - l.bitmap.width) / 2), Math.round((h - l.bitmap.height) / 2));
  await c.write(g); console.log('logo du menu', w + 'x' + h);
})().catch(e => console.log('ERREUR', e.message));
