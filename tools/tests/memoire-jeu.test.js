// 3.7.23 (v57-perf) : mémoire et arguments Java du jeu (src/assets/js/utils/memoire-jeu.js, module du launcher chargé ici tel quel)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '../../src/assets/js/utils/memoire-jeu.js'), 'utf8');
const charger = () => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const GO = 1024 ** 3;

test('conseil selon la mémoire du PC', async () => {
    const { memoireConseillee } = await charger();
    assert.deepStrictEqual(memoireConseillee(7.8), { min: 2, max: 4 });     // PC de 8 Go (Windows en montre 7,8) : la moitié
    assert.deepStrictEqual(memoireConseillee(15.8), { min: 4, max: 6 });    // 16 Go : comme avant
    assert.deepStrictEqual(memoireConseillee(31.8), { min: 4, max: 8 });
    assert.deepStrictEqual(memoireConseillee(5.9), { min: 1.5, max: 3 });
    assert.deepStrictEqual(memoireConseillee(3.8), { min: 1.5, max: 2 });   // PC de 4 Go : 2 Go (avant 3)
    assert.deepStrictEqual(memoireConseillee(7.0), { min: 2, max: 4 });     // 8 Go dont 1 Go gardé par la carte graphique
    assert.deepStrictEqual(memoireConseillee(11.8), { min: 3, max: 6 });
    assert.deepStrictEqual(memoireConseillee(NaN), { min: 2, max: 4 });
});

test('auto suit le PC, un choix à la main est gardé sous le plafond', async () => {
    const { memoireJeu } = await charger();
    assert.deepStrictEqual(memoireJeu({ min: 4, max: 6, auto: true }, 7.8 * GO), { min: 2, max: 4 });
    assert.deepStrictEqual(memoireJeu({ min: 4, max: 10 }, 63.8 * GO), { min: 4, max: 10 });      // le PC d'Eddy : rien ne change
    assert.deepStrictEqual(memoireJeu({ min: 4, max: 6 }, 15.8 * GO), { min: 4, max: 6 });        // ancien réglage, 16 Go : pareil
    assert.deepStrictEqual(memoireJeu({ min: 4, max: 6 }, 7.8 * GO), { min: 4, max: 5 });         // 8 Go : 2,5 Go laissés à Windows
    assert.deepStrictEqual(memoireJeu({ min: 4, max: 6 }, 5.9 * GO), { min: 3, max: 3 });
    assert.deepStrictEqual(memoireJeu(undefined, 31.8 * GO), { min: 4, max: 8 });
    assert.deepStrictEqual(memoireJeu({ min: '1', max: '2' }, 15.8 * GO), { min: 1, max: 2 });    // valeurs en texte (anciens réglages)
});

test('arguments Java : plus de MaxGCPauseMillis=200 ni de doublons', async () => {
    const { argumentsJvm } = await charger();
    assert.deepStrictEqual(argumentsJvm(['-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200']), ['-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled']);
    assert.deepStrictEqual(argumentsJvm(['-XX:+UseG1GC', ' -XX:+UseG1GC ', '', null, '-Dfoo=1', '-Dfoo=2']), ['-XX:+UseG1GC', '-Dfoo=1']);
    assert.deepStrictEqual(argumentsJvm(undefined), []);
});

test('3.7.32 : jamais plus de la moitié de la mémoire du PC en « auto »', async () => {
    const { memoireConseillee, memoireNominale } = await charger();
    for (const go of [3.6, 3.8, 5.6, 5.9, 6.9, 7.4, 7.8, 11.6, 11.8, 15.6, 15.8, 23.8, 31.8, 63.8]) {
        const { min, max } = memoireConseillee(go);
        assert.ok(max <= memoireNominale(go) / 2, `${go} Go : ${max} Go conseillés`);
        assert.ok(min > 0 && min <= max);
    }
    assert.strictEqual(memoireNominale(7.8), 8);
    assert.strictEqual(memoireNominale(15.8), 16);
    assert.strictEqual(memoireNominale(5.9), 6);
});
