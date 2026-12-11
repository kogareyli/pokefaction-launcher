// 11/12 (optimisation du lancement) : l'anti-triche ne lit plus les packs de ressources en entier, seulement le sommaire du zip
// et les modèles de blocs regardés (src/assets/js/utils/anti-triche.js, module du launcher chargé ici tel quel).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

globalThis.require = require; // le module du launcher utilise require (comme dans Electron)
const source = fs.readFileSync(path.join(__dirname, '../../src/assets/js/utils/anti-triche.js'), 'utf8');
const charger = () => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

/** Petit zip (méthode 8 = compressé, 0 = stocké), avec des fichiers de remplissage pour qu'il soit gros. */
function zip(fichiers, methode = 8) {
    const locaux = [], sommaire = [];
    let pos = 0;
    for (const [nom, contenu] of Object.entries(fichiers)) {
        const brut = Buffer.from(contenu);
        const donnees = methode === 8 ? zlib.deflateRawSync(brut) : brut;
        const n = Buffer.from(nom);
        const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(methode, 8);
        l.writeUInt32LE(donnees.length, 18); l.writeUInt32LE(brut.length, 22); l.writeUInt16LE(n.length, 26);
        const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(methode, 10);
        c.writeUInt32LE(donnees.length, 20); c.writeUInt32LE(brut.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
        locaux.push(l, n, donnees); sommaire.push(c, n);
        pos += 30 + n.length + donnees.length;
    }
    const s = Buffer.concat(sommaire);
    const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(sommaire.length / 2, 8); fin.writeUInt16LE(sommaire.length / 2, 10);
    fin.writeUInt32LE(s.length, 12); fin.writeUInt32LE(pos, 16);
    return Buffer.concat([...locaux, s, fin]);
}

test('pack x-ray repéré sans lire tout le zip, pack normal gardé', async () => {
    const { analyserJeu } = await charger();
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-at-'));
    try {
        fs.mkdirSync(path.join(d, 'resourcepacks'));
        const remplissage = {};
        for (let i = 0; i < 200; i++) remplissage[`assets/pf/textures/t${i}.png`] = Buffer.alloc(20000, i);
        fs.writeFileSync(path.join(d, 'resourcepacks', 'Joli pack.zip'), zip({ ...remplissage, 'assets/minecraft/models/block/stone.json': '{"parent":"block/cube_all","textures":{"all":"block/stone"}}' }));
        fs.writeFileSync(path.join(d, 'resourcepacks', 'Pierres.zip'), zip({ ...remplissage, 'assets/minecraft/models/block/stone.json': '{"parent":"block/cube_all","elements":[]}' }));
        fs.writeFileSync(path.join(d, 'resourcepacks', 'Ardoise.zip'), zip({ 'assets\\minecraft\\blockstates\\deepslate.json': '{"variants":{"":{"model":"minecraft:block/air"}}}' }, 0));
        fs.writeFileSync(path.join(d, 'resourcepacks', 'Abîmé.zip'), Buffer.from('pas un zip'));
        const corrige = await analyserJeu(d, () => { });
        assert.strictEqual(corrige.length, 2);
        assert.deepStrictEqual(fs.readdirSync(path.join(d, 'resourcepacks')).sort(), ['Abîmé.zip', 'Joli pack.zip']);
        assert.deepStrictEqual(fs.readdirSync(path.join(d, 'resourcepacks-retires')).sort(), ['Ardoise.zip', 'Pierres.zip']);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
