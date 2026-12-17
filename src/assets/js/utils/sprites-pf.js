/**
 * 3.7.30 (Eddy : « mon équipe n'a pas d'images, ce sont les nouveaux Pokémon : mets-les en 2D, en pixel ») : les Pokémon de
 * PokéFaction (n° 2000 et plus, absents de PokeAPI) ont un sprite pixel du launcher, calculé depuis leur modèle du jeu
 * (3d-pokefaction/sprites-pf). 3.7.31 : sorti de l'ancienne page Profil de Noël, il sert à l'équipe de l'onglet PokéFaction.
 */

const SPRITES_PF = new Set(['astreon','aurorion','balunette','boreel','carapyre','cetastral','chronogivre','craterox','duvolt','eclipsor','eueu','eug','eugeo','falochat','fanalion','fulgoral','galvaloup','griffoudre','lampaton','louvolt','nebaleine','prismaille','ryry','ryu','ryuk','solarion','tortison','volplume','voltigarou']);
const DEX_PF = {2064:'astreon',2054:'aurorion',2043:'balunette',2052:'boreel',2047:'carapyre',2045:'cetastral',2061:'chronogivre',2048:'craterox',2026:'duvolt',2062:'eclipsor',2073:'eueu',2074:'eug',2075:'eugeo',2030:'falochat',2031:'fanalion',2063:'fulgoral',2050:'galvaloup',2028:'griffoudre',2029:'lampaton',2049:'louvolt',2044:'nebaleine',2053:'prismaille',2070:'ryry',2071:'ryu',2072:'ryuk',2060:'solarion',2046:'tortison',2027:'volplume',2051:'voltigarou'};

const idEspece = e => String(e ?? '').toLowerCase().replace(/^[a-z_]+:/, '').replace(/[^a-z0-9]/g, '');

/** Sprite pixel d'un Pokémon de PokéFaction (par espèce, sinon par n° du Pokédex), ou null. */
export function spritePf(dex, espece) {
    const e = idEspece(espece);
    const id = SPRITES_PF.has(e) ? e : DEX_PF[Number(dex)] || null;
    return id ? `assets/images/pokemon-pf/${id}.png` : null;
}
