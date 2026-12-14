// 14/12 (Eddy : « crée un truc caché dans le menu pour mettre ce serveur caché, que moi, keijiro et congolisse on ait accès ») :
// la case cachée du rail (celle de « PokéFaction Test », visible seulement par les pseudos de case_visible) lance maintenant
// le serveur d'horreur « La Roue ». Le nom d'instance reste « PokeFaction-Test » : il est écrit dans le launcher
// (utils/serveur-test.js), le changer demanderait une nouvelle version du launcher.
//   node tools/instance-roue.js [chemin du jar roue]   (puis commit + push de web/instances et web/files-roue)
// Le jar du mod est hébergé ici (web/files-roue/mods), sous un nom qui change à chaque version (jamais l'ancien gardé
// en cache par GitHub) ; les trois autres mods viennent de Modrinth.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const RACINE = path.resolve(__dirname, '..');
const F = path.join(RACINE, 'web', 'instances');
const SORTIE = path.join(RACINE, 'web', 'files-roue');
const BRUT = 'https://raw.githubusercontent.com/kogareyli/pokefaction-launcher/main/web/files-roue/';
const JAR = process.argv[2] || 'C:/Users/koga/Desktop/Travail/Game Design/mod-roue/build/libs/roue-1.0.0.jar';
const ADRESSE = 'dedication-legends.tun.ply.gg', PORT = 51933;
const JOUEURS = ['Starless_Kirito', 'starless_kirito', 'koga', 'xkeijiro', 'kxjiro', 'congoglisse'];

const MODRINTH = [
    { path: 'mods/fabric-api-0.116.9+1.21.1.jar', size: 2425600, hash: 'e41cb63b923a6064021c5a30afa4e844b82ca6e9',
        url: 'https://cdn.modrinth.com/data/P7dR8mSH/versions/yGAe1owa/fabric-api-0.116.9%2B1.21.1.jar' },
    { path: 'mods/corner-entity-2.0.0+1.21.1.jar', size: 2657064, hash: '697f2da43daca1de85552874abd0a3350c4e689b',
        url: 'https://cdn.modrinth.com/data/OgLaprYY/versions/4X0FgsDk/corner-entity-2.0.0%2B1.21.1.jar' },
    { path: 'mods/sound-physics-remastered-fabric-1.21.1-1.5.5.jar', size: 208729, hash: 'af3e76f92b6de5aa5c8df8a5d41a6dec7fae4d90',
        url: 'https://cdn.modrinth.com/data/qyVF9oeo/versions/6O6AtcYQ/sound-physics-remastered-fabric-1.21.1-1.5.5.jar' },
];

const octets = fs.readFileSync(JAR);
const sha1 = crypto.createHash('sha1').update(octets).digest('hex');
const nom = `roue-${sha1.slice(0, 8)}.jar`;
fs.mkdirSync(path.join(SORTIE, 'mods'), { recursive: true });
for (const ancien of fs.readdirSync(path.join(SORTIE, 'mods'))) if (ancien !== nom) fs.unlinkSync(path.join(SORTIE, 'mods', ancien));
fs.writeFileSync(path.join(SORTIE, 'mods', nom), octets);
// Réglages d'Eddy (son test du 14/12 : son, vidéo, FOV, musique coupée…) pour tout le monde, remis à chaque Jouer ;
// sans sa sensibilité de souris (chacun garde la sienne par défaut). Fichier : web/files-roue/options.txt
const reglages = fs.readFileSync(path.join(SORTIE, 'options.txt'));
const shaReglages = crypto.createHash('sha1').update(reglages).digest('hex');
const manifest = [...MODRINTH, { path: `mods/${nom}`, size: octets.length, hash: sha1, url: `${BRUT}mods/${nom}` },
    { path: 'options.txt', size: reglages.length, hash: shaReglages, url: `${BRUT}options.txt?v=${shaReglages.slice(0, 8)}` }];
fs.writeFileSync(path.join(SORTIE, 'manifest.json'), JSON.stringify(manifest, null, 1));

const j = JSON.parse(fs.readFileSync(F, 'utf8'));
const pf = j.PokeFaction;
j['PokeFaction-Test'] = {
    name: 'PokeFaction-Test',
    url: `${BRUT}manifest.json`,
    loader: { ...pf.loader },
    verify: true,
    // ce que le jeu écrit lui-même (mondes, captures, réglages, ticket…) n'est jamais effacé ; les mods en trop, si
    ignored: [...new Set([...pf.ignored, 'roue'])].filter(p => p !== 'options.txt'),
    // jamais choisie toute seule : seulement par la case cachée (case_visible). Pas de liste blanche ici : elle compare le
    // pseudo à la majuscule près et renvoyait Eddy sur PokéFaction ; c'est le serveur qui filtre (whitelist.json)
    whitelistActive: false,
    whitelist: JOUEURS,
    status: { nameServer: 'La Roue', ip: ADRESSE, port: PORT },
    jvm_args: [...(pf.jvm_args || [])],
    game_args: ['--quickPlayMultiplayer', `${ADRESSE}:${PORT}`],
    serveurs_pokefaction: [],
    sous_titre: 'La Roue',
    case_visible: JOUEURS,
};
// FERME=1 : la case est là mais Jouer affiche « Bientôt » (serveur pas encore prêt)
if (process.env.FERME) j['PokeFaction-Test'].ferme = { titre: 'Bientôt', message: 'La Roue se prépare. Reviens dans quelques minutes.' };
fs.writeFileSync(F, JSON.stringify(j, null, 4));
console.log(`case cachée -> La Roue (${ADRESSE}:${PORT}), mod ${nom} (${(octets.length / 1048576).toFixed(1)} Mo), visible pour ${JOUEURS.join(', ')}`);
