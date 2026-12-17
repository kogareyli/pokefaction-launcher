// 3.7.32 : préréglages graphiques (src/assets/js/utils/graphismes.js, module du launcher chargé ici tel quel)
// Eddy 17/12 : « pour les nouveaux joueurs, tu ne mets pas les shaders, pour pas qu'ils buggent »
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '../../src/assets/js/utils/graphismes.js'), 'utf8');
const charger = () => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('« Automatique » n\'allume jamais les shaders, même avec une très bonne carte', async () => {
    const { choisirModeAuto, MODES_GRAPHIQUES } = await charger();
    const cartes = ['nvidia geforce rtx 4090', 'nvidia geforce rtx 3060 laptop gpu', 'nvidia geforce gtx 1080', 'amd radeon rx 7900 xtx',
        'amd radeon pro w6800', 'intel(r) arc(tm) a770 graphics', 'intel(r) iris(r) xe graphics', 'intel(r) uhd graphics 620',
        'amd radeon(tm) graphics', 'microsoft basic render driver', '', undefined];
    for (const carte of cartes) for (const go of [3.8, 7.8, 15.8, 31.8, 63.8, NaN]) {
        const mode = choisirModeAuto(carte, go);
        assert.ok(['faible', 'equilibre'].includes(mode), `${carte} / ${go} Go → ${mode}`);
        assert.strictEqual(MODES_GRAPHIQUES[mode].shaders, false);
    }
});

test('carte correcte et 8 Go → équilibré ; carte faible ou petit PC → PC faible', async () => {
    const { choisirModeAuto } = await charger();
    assert.strictEqual(choisirModeAuto('nvidia geforce rtx 4070', 31.8), 'equilibre');
    assert.strictEqual(choisirModeAuto('nvidia geforce gtx 1650', 7.8), 'equilibre');
    assert.strictEqual(choisirModeAuto('intel(r) iris(r) xe graphics', 15.8), 'equilibre');
    assert.strictEqual(choisirModeAuto('intel(r) uhd graphics 620', 15.8), 'faible');
    assert.strictEqual(choisirModeAuto('nvidia geforce rtx 3060', 5.9), 'faible');
    assert.strictEqual(choisirModeAuto('', 15.8), 'faible');
});

test('préréglages légers : distance 8 ou 10 sans shaders, « Beau » seulement s\'il est choisi', async () => {
    const { MODES_GRAPHIQUES } = await charger();
    assert.strictEqual(MODES_GRAPHIQUES.faible.options.renderDistance, '8');
    assert.strictEqual(MODES_GRAPHIQUES.equilibre.options.renderDistance, '10');
    assert.strictEqual(MODES_GRAPHIQUES.faible.shaders, false);
    assert.strictEqual(MODES_GRAPHIQUES.equilibre.shaders, false);
    assert.strictEqual(MODES_GRAPHIQUES.beau.shaders, true);
});
