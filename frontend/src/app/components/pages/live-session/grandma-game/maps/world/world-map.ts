/**
 * The map of the world: where its places are and which roads join them. Places are given in
 * kilometres (east, north) and metres of elevation; roads only say which two places they
 * join: their bends, hairpins and hills are designed from the regions they cross
 * (road-design.ts). To grow the world, add places and roads here.
 *
 *                   Pack ice (north)            Clouds ── Moon
 *    Highlands    Fjords    Glacier ────── Alps ──┘
 *    Nord (pavé)  Polder    Ardennes ───── Alps ────────── Japan
 *                 Flanders  Lake Como
 *                 Riviera   Tuscany ────── Mesa ── Jungle
 *                 Reef      Sahara ─────── Savanna ─ Volcano (south)
 *
 * A place keeps its id for good: ids are what a saved start and a ghost remember.
 */
import { RegionId, World, WorldNode, WorldRoad } from './world-types';

type NodeRow = [id: string, xKm: number, yKm: number, z: number, region: RegionId, name: string];

const NODES: NodeRow[] = [
  // Polder: sea level, canals and windmills.
  ['P1', 2, 26, 1, 'polder', 'Molendorp'],
  ['P2', 7, 24, 2, 'polder', 'Tulpenhoek'],
  ['P3', 4, 31, 1, 'polder', 'Kaasmarkt'],
  ['P4', 9, 30, 0, 'polder', 'Dijkzicht'],
  ['P5', -1, 21, 1, 'polder', 'Waterland'],
  ['P6', -4.5, 25.5, 1, 'polder', 'Zeedijk'],
  ['P7', 9.5, 35, 2, 'polder', 'Zevenbruggen'],
  // Fjords: a harbour, waterfalls and a high road.
  ['F1', 0, 38, 5, 'fjord', 'Havnvik'],
  ['F2', 5, 42, 180, 'fjord', 'Steinfoss'],
  ['F3', 1, 47, 60, 'fjord', 'Ørnefjell'],
  ['F4', 7, 49, 20, 'fjord', 'Bryggen'],
  ['F5', -4.5, 44, 420, 'fjord', 'Trollveien'],
  // Glacier: roads through and under the ice.
  ['G1', 12, 49, 420, 'glacier', 'Isbre'],
  ['G2', 15, 54, 760, 'glacier', 'Blåhall'],
  ['G3', 20, 52, 1050, 'glacier', 'Frostkam'],
  ['G4', 11, 57, 380, 'glacier', 'Kaldbu'],
  ['G5', 29, 55, 1500, 'glacier', 'Sérac-Haut'],
  // Pack ice: flat white roads on the frozen sea.
  ['I1', 4, 60, 3, 'icefield', 'Pingvinbukta'],
  ['I2', 12, 63, 3, 'icefield', 'Isodden'],
  ['I3', 20, 61, 4, 'icefield', 'Nordlys'],
  ['I4', -3, 55, 3, 'icefield', 'Kvitvik'],
  // Ardennes: steep little walls and cobbles.
  ['A1', 15, 25, 250, 'ardennes', 'Malmedet'],
  ['A2', 17, 31, 235, 'ardennes', 'Roche-aux-Faucons'],
  ['A3', 24, 24, 420, 'ardennes', 'Stockeu'],
  ['A4', 19, 20, 292, 'ardennes', 'La Redoute'],
  ['A5', 26, 33, 494, 'ardennes', 'Wanne'],
  ['A10', 21.5, 27.5, 420, 'ardennes', 'Houffalize'],
  ['A11', 21.5, 34.5, 556, 'ardennes', 'Col du Rosier'],
  ['A12', 21.5, 17, 190, 'ardennes', 'Saint-Nicolas'],
  // The bergs of Flanders, each at its real height: the place is the top of the climb.
  ['A6', 12, 28.4, 111, 'flanders', 'Oude Kwaremont'],
  ['A7', 13.2, 25.4, 80, 'flanders', 'Paterberg'],
  ['A8', 10.3, 23.4, 78, 'flanders', 'Koppenberg'],
  ['A9', 13.4, 21.2, 110, 'flanders', 'Kapelmuur'],
  ['V1', 9.4, 26.4, 14, 'flanders', 'Oudenaarde'],
  ['V2', 7.8, 20.4, 90, 'flanders', 'Taaienberg'],
  ['V3', 10.8, 18.2, 105, 'flanders', 'Bosberg'],
  // Alps: valleys, cols and a road to the sky.
  ['L1', 31, 30, 700, 'alpine', 'Valbelle'],
  ['L2', 34, 36, 1150, 'alpine', 'Les Mélèzes'],
  ['L3', 38, 33, 1600, 'alpine', 'Col des Marmottes'],
  ['L4', 33, 42, 1400, 'alpine', 'Lac Bleu'],
  ['L5', 40, 42, 2050, 'alpine', 'Col du Ciel'],
  ['L6', 40, 27, 1100, 'alpine', 'Pierrefeu'],
  ['L7', 27, 47, 1500, 'alpine', 'Combe Froide'],
  ['L9', 46.5, 33, 1750, 'alpine', "Refuge de l'Aigle"],
  ['L10', 55, 31, 1300, 'alpine', "Val d'Azur"],
  // Kingdom of the clouds: golden roads over the cloud sea.
  ['C1', 43, 46, 2400, 'clouds', 'Porte des Nuées'],
  ['C2', 48, 49, 2650, 'clouds', 'Arc-en-Ciel'],
  ['C3', 52, 45, 2800, 'clouds', 'Cumulonimbe'],
  ['C4', 47, 53, 2550, 'clouds', 'Île Flottante'],
  ['C5', 38, 54, 2100, 'clouds', 'Escalier des Brumes'],
  ['C6', 55, 51.5, 2900, 'clouds', 'Jardin Suspendu'],
  // Tuscany: cypress lanes and hill towns.
  ['T1', 14, 14, 320, 'toscana', 'San Cipresso'],
  ['T2', 20, 11, 450, 'toscana', 'Montevino'],
  ['T3', 25, 15, 280, 'toscana', "Poggio d'Oro"],
  ['T4', 17, 7, 180, 'toscana', 'Val di Grano'],
  ['T6', 22.5, 4.5, 350, 'toscana', 'Colle Bianco'],
  // Riviera: the corniche above the sea.
  ['R1', 2, 6, 5, 'riviera', 'Port-Azur'],
  ['R2', 7, 4, 60, 'riviera', 'Cap Soleil'],
  ['R3', 9, 9, 220, 'riviera', 'Les Lavandes'],
  ['R4', -2, 9, 30, 'riviera', 'Calanque'],
  ['R5', 1, 15, 10, 'riviera', 'Plage-Dorée'],
  // The finale of Milano-Sanremo: the Cipressa, then the Poggio and its descent to the sea.
  ['R6', 4.2, 13.2, 239, 'riviera', 'Cipressa'],
  ['R7', 5.6, 7.5, 160, 'riviera', 'Poggio di Sanremo'],
  ['R8', -3.5, 12.5, 130, 'riviera', 'Capo Berta'],
  ['R9', -6, 6, 67, 'riviera', 'Capo Mele'],
  // The reef: a glass tunnel leads under the sea.
  ['U1', 0, 1, -12, 'reef', 'Tunnel de Verre'],
  ['U2', -5, -3, -35, 'reef', 'Jardin de Corail'],
  ['U3', 2, -6, -55, 'reef', "L'Épave"],
  ['U4', 6, -2, -25, 'reef', 'Grotte Bleue'],
  ['U5', -2.5, -11, -75, 'reef', 'Atlantide'],
  // Mesa: red buttes and long straight roads.
  ['M0', 29, 12, 600, 'mesa', 'Sierra Alta'],
  ['M1', 33, 10, 950, 'mesa', 'Dusty Springs'],
  ['M2', 38, 6, 1100, 'mesa', 'Red Butte'],
  ['M3', 43, 11, 1250, 'mesa', 'Coyote Pass'],
  ['M4', 46, 4, 800, 'mesa', 'Canyon Gate'],
  ['M5', 44, 19, 1200, 'mesa', 'Eagle Mesa'],
  // Jungle: a river, giant trees and a lost temple.
  ['J0', 49, 13, 750, 'jungle', 'Mirador'],
  ['J1', 52, 6, 300, 'jungle', 'Rio Verde'],
  ['J2', 56, 12, 380, 'jungle', 'Selva Alta'],
  ['J3', 60, 7, 180, 'jungle', 'Templo Perdido'],
  ['J4', 55, 18, 250, 'jungle', 'Cascada'],
  ['J5', 62, 14, 60, 'jungle', 'Puerto Liana'],
  ['J6', 66, 9.5, 120, 'jungle', 'El Dorado'],
  // Lake Como, the land of Il Lombardia: the chapel of the Ghisallo, the wall of Sormano,
  // then Civiglio and San Fermo above the finish in Como.
  ['T5', 29, 21.2, 754, 'lario', 'Madonna del Ghisallo'],
  ['L8', 32.2, 24.2, 1124, 'lario', 'Muro di Sormano'],
  ['O1', 36.5, 15.5, 205, 'lario', 'Bellagio'],
  ['O2', 33.5, 17, 201, 'lario', 'Como'],
  ['O3', 36.5, 19.5, 613, 'lario', 'Civiglio'],
  ['O4', 30.5, 15.2, 397, 'lario', 'San Fermo della Battaglia'],
  // The Hell of the North: flat fields and the five-star pavé of Paris-Roubaix, from
  // Compiègne to the velodrome.
  ['N0', -12, 10.5, 40, 'nord', 'Compiègne'],
  ['N1', -17, 15, 25, 'nord', 'Wallers'],
  ['N2', -14.5, 18, 22, 'nord', "Trouée d'Arenberg"],
  ['N3', -19.5, 21, 35, 'nord', 'Orchies'],
  ['N4', -14.5, 23.5, 62, 'nord', 'Mons-en-Pévèle'],
  ['N5', -11, 26.5, 40, 'nord', 'Camphin-en-Pévèle'],
  ['N6', -8.6, 28.6, 46, 'nord', "Carrefour de l'Arbre"],
  ['N7', -6.5, 32.5, 30, 'nord', 'Roubaix'],
  // Highlands: lochs, moors and a pass in the rain.
  ['H1', -9, 40.5, 40, 'highlands', 'Glenmore'],
  ['H2', -15, 43, 120, 'highlands', 'Loch Dubh'],
  ['H3', -11.5, 47.5, 520, 'highlands', 'Ben Corrie'],
  ['H4', -20, 49.5, 60, 'highlands', 'Invermoor'],
  ['H5', -14, 54, 630, 'highlands', 'Bealach Mòr'],
  ['H6', -8, 53.5, 180, 'highlands', 'Castle Brae'],
  ['H7', -19, 59.5, 5, 'highlands', 'Port Thistle'],
  // Japan in spring: blossom in the valleys, a gate to the clouds at the top.
  ['K1', 67.5, 17, 40, 'sakura', 'Hanamachi'],
  ['K2', 72, 22, 120, 'sakura', 'Sakuragawa'],
  ['K3', 66, 24, 380, 'sakura', 'Takeyama'],
  ['K4', 78, 17.5, 260, 'sakura', 'Torii-no-Saka'],
  ['K5', 71, 30, 700, 'sakura', 'Yukimine'],
  ['K6', 80, 27, 620, 'sakura', 'Tsukimi'],
  ['K7', 64, 35, 1400, 'sakura', 'Kumo-no-Mon'],
  // Sahara: an oasis, the great erg and the pyramids.
  ['D1', 15.5, -1.5, 90, 'dunes', 'Bab el-Sahra'],
  ['D2', 10, -10, 40, 'dunes', 'Oasis Zerka'],
  ['D3', 19, -10, 160, 'dunes', 'Erg Doré'],
  ['D4', 14, -17, 210, 'dunes', 'Ksar el-Kebir'],
  ['D5', 22.5, -18.5, 110, 'dunes', 'Les Pyramides'],
  ['D6', 8.5, -21.5, 60, 'dunes', 'Puits du Chamelier'],
  // Savanna: golden grass, acacias and big animals.
  ['S1', 34, -2.5, 700, 'savanna', 'Kilima'],
  ['S2', 41, -6, 520, 'savanna', 'Baobab-Kuu'],
  ['S3', 30, -11, 420, 'savanna', 'Mto wa Tembo'],
  ['S4', 37, -14.5, 560, 'savanna', 'Jiwe la Simba'],
  ['S5', 45.5, -13, 380, 'savanna', 'Twiga'],
  ['S6', 33, -22, 300, 'savanna', 'Ziwa'],
  ['S7', 42, -23, 340, 'savanna', 'Ngoma'],
  // The volcano: roads of ash between rivers of lava.
  ['Y1', 56, -3, 350, 'volcano', 'Porte des Cendres'],
  ['Y2', 63, -7.5, 520, 'volcano', 'Lac de Lave'],
  ['Y3', 54.5, -11.5, 640, 'volcano', 'Soufrière'],
  ['Y4', 61, -16, 1150, 'volcano', 'Le Cratère'],
  ['Y5', 69, -14, 480, 'volcano', 'Obsidienne'],
  ['Y6', 56, -23, 420, 'volcano', 'Les Fumerolles'],
  // The Moon, reached from the highest of the clouds.
  ['X1', 59.5, 47.5, 3000, 'moon', 'Mer de la Tranquillité'],
  ['X2', 57, 55, 3080, 'moon', 'Cratère Tycho'],
  ['X3', 65, 52, 3040, 'moon', 'Base Séléné'],
  ['X4', 70, 47, 3120, 'moon', 'Clair de Terre'],
  ['X5', 68.5, 58.5, 3400, 'moon', 'Mont Huygens'],
  ['X6', 77, 55.5, 3020, 'moon', 'Face Cachée'],
];

/** [from, to] and, now and then, a few words of design. */
type RoadRow = [from: string, to: string, extra?: Partial<WorldRoad>];

const ROADS: RoadRow[] = [
  // Polder
  ['P1', 'P2'],
  ['P1', 'P3'],
  ['P3', 'P4'],
  ['P2', 'P4'],
  ['P1', 'P5'],
  // Polder ↔ fjords, Ardennes, Riviera
  ['P3', 'F1'],
  ['P2', 'A8'],
  ['P5', 'R5'],
  // Fjords
  ['F1', 'F2'],
  ['F2', 'F3'],
  ['F3', 'F4'],
  ['F2', 'F4'],
  ['F4', 'G1'],
  ['F3', 'I4'],
  // Glacier
  ['G1', 'G2'],
  ['G2', 'G3'],
  ['G1', 'G3', { hairpins: true }],
  ['G2', 'G4'],
  ['G4', 'G1'],
  ['G3', 'G5'],
  ['G4', 'I2'],
  ['G4', 'I1'],
  ['G4', 'I3'],
  // Pack ice
  ['I1', 'I2'],
  ['I2', 'I3'],
  ['I1', 'I4'],
  // The finale of the Ronde: Oude Kwaremont, Paterberg, Koppenberg, then the Muur.
  ['P4', 'A6', { climb: 'kwaremont' }],
  ['A6', 'A7', { climb: 'paterberg' }],
  ['A7', 'A8', { climb: 'koppenberg' }],
  ['A8', 'A9', { climb: 'kapelmuur' }],
  ['A9', 'A1'],
  // Ardennes, with the côtes of Liège-Bastogne-Liège
  ['A6', 'A2', { climb: 'roche' }],
  ['A1', 'A2'],
  ['A2', 'A5', { climb: 'wanne' }],
  ['A1', 'A4', { climb: 'redoute' }],
  ['A4', 'A3', { climb: 'stockeu' }],
  ['A3', 'A5'],
  ['A1', 'A3'],
  ['A5', 'L1'],
  ['A4', 'T1'],
  ['A3', 'T3'],
  // Alps
  ['L1', 'L2'],
  ['L2', 'L3'],
  ['L1', 'L6'],
  ['L3', 'L6'],
  ['L2', 'L4'],
  ['L4', 'L5'],
  ['L3', 'L5'],
  ['L4', 'L7'],
  ['L7', 'G3'],
  ['L7', 'G5'],
  ['L5', 'C1'],
  // Clouds
  ['C1', 'C2'],
  ['C2', 'C3'],
  ['C3', 'C1'],
  ['C2', 'C4'],
  ['C3', 'C4'],
  ['C4', 'C5'],
  ['C5', 'G5'],
  // Tuscany
  ['T1', 'T2'],
  ['T2', 'T3'],
  ['T1', 'T4'],
  ['T4', 'T2'],
  ['T4', 'R3'],
  ['T1', 'R3'],
  ['T3', 'M0'],
  // Il Lombardia: the Ghisallo and its chapel, then the wall of Sormano.
  ['T3', 'T5', { climb: 'ghisallo' }],
  ['T5', 'L8', { climb: 'sormano' }],
  ['L8', 'L1', { hairpins: true }],
  ['L8', 'L6'],
  // Riviera
  ['R1', 'R2'],
  ['R2', 'R3'],
  ['R3', 'R7'],
  ['R5', 'R6', { climb: 'cipressa' }],
  ['R6', 'R7', { climb: 'poggio' }],
  ['R7', 'R1', { hairpins: true }],
  ['R1', 'R4'],
  ['R4', 'R5'],
  ['R1', 'U1'],
  ['U4', 'R2'],
  // Reef
  ['U1', 'U2'],
  ['U2', 'U3'],
  ['U3', 'U4'],
  ['U4', 'U1'],
  ['U1', 'U3'],
  // Mesa
  ['M0', 'M1'],
  ['M1', 'M2', { bends: 0.5 }],
  ['M2', 'M3'],
  ['M2', 'M4'],
  ['M3', 'M4'],
  ['M3', 'M5'],
  ['M5', 'L6'],
  ['M4', 'J1'],
  ['M3', 'J0'],
  // Jungle
  ['J0', 'J2'],
  ['J0', 'J4'],
  ['J1', 'J3'],
  ['J1', 'J2'],
  ['J2', 'J3'],
  ['J2', 'J4'],
  ['J4', 'J5'],
  ['J3', 'J5'],
  ['J5', 'J6'],
  ['J3', 'J6'],
  // Polder: the sea dyke and the seven bridges
  ['P1', 'P6'],
  ['P5', 'P6'],
  ['P4', 'P7'],
  ['P3', 'P7'],
  ['P7', 'F2'],
  ['P7', 'A2'],
  // Flanders: Oudenaarde, then the Taaienberg and the Bosberg after the Muur
  ['V1', 'P2'],
  ['V1', 'A6'],
  ['V1', 'A8'],
  ['A8', 'V2', { climb: 'taaienberg' }],
  ['A9', 'V3', { climb: 'bosberg' }],
  ['V2', 'V3'],
  ['V2', 'P5'],
  ['V3', 'T1'],
  ['V2', 'R6'],
  // More côtes of Liège-Bastogne-Liège
  ['A1', 'A10', { climb: 'saintroch' }],
  ['A10', 'A3'],
  ['A10', 'A5'],
  ['A2', 'A11', { climb: 'rosier' }],
  ['A11', 'A5'],
  ['A4', 'A12', { climb: 'saintnicolas' }],
  ['A12', 'T3'],
  // Paris-Roubaix: Arenberg, Mons-en-Pévèle, the Carrefour de l'Arbre, the velodrome
  ['N0', 'N1'],
  ['N1', 'N2', { climb: 'arenberg' }],
  ['N1', 'N3'],
  ['N2', 'N3'],
  ['N3', 'N4', { climb: 'pevele' }],
  ['N2', 'N4'],
  ['N4', 'N5'],
  ['N5', 'N6', { climb: 'arbre' }],
  ['N6', 'N7'],
  ['N5', 'P6'],
  ['N7', 'F1'],
  ['N6', 'P6'],
  ['N0', 'R9'],
  ['N0', 'R8'],
  // Riviera: the capi before the Cipressa
  ['R4', 'R8', { climb: 'capoberta' }],
  ['R8', 'R5'],
  ['R4', 'R9'],
  // Lake Como
  ['O2', 'O3', { climb: 'civiglio' }],
  ['O2', 'O4', { climb: 'sanfermo' }],
  ['O1', 'O2'],
  ['O1', 'O3'],
  ['O2', 'T5'],
  ['O3', 'L8'],
  ['O3', 'L6'],
  ['O3', 'M5'],
  ['O4', 'T3'],
  ['O4', 'M0'],
  ['O1', 'M1'],
  // Alps: the eagle's refuge and the way down to Japan
  ['L6', 'L9'],
  ['L3', 'L9'],
  ['L5', 'L9'],
  ['L9', 'L10'],
  ['L10', 'K7'],
  // Highlands
  ['N7', 'H1'],
  ['F1', 'H1'],
  ['F1', 'F5'],
  ['F3', 'F5'],
  ['F5', 'H3'],
  ['H1', 'H2'],
  ['H1', 'H3'],
  ['H2', 'H3'],
  ['H2', 'H4'],
  ['H3', 'H5'],
  ['H3', 'H6'],
  ['H4', 'H5'],
  ['H5', 'H6'],
  ['H5', 'H7'],
  ['H4', 'H7'],
  ['H6', 'I4'],
  // Japan
  ['J5', 'K1'],
  ['J6', 'K1'],
  ['K1', 'K2'],
  ['K1', 'K3'],
  ['K2', 'K3'],
  ['K2', 'K4'],
  ['K1', 'K4'],
  ['K2', 'K5'],
  ['K3', 'K5'],
  ['K4', 'K6'],
  ['K5', 'K6'],
  ['K5', 'K7'],
  // Tuscany ↔ Sahara
  ['T2', 'T6'],
  ['T4', 'T6'],
  ['T6', 'D1'],
  ['T4', 'D1'],
  ['R2', 'D1'],
  // Sahara
  ['D1', 'D2'],
  ['D1', 'D3'],
  ['D2', 'D3'],
  ['D2', 'D4'],
  ['D3', 'D4'],
  ['D3', 'D5'],
  ['D4', 'D5'],
  ['D4', 'D6'],
  ['D2', 'D6'],
  // Savanna
  ['M2', 'S1'],
  ['M4', 'S2'],
  ['S1', 'S2'],
  ['S1', 'S3'],
  ['S2', 'S4'],
  ['S3', 'S4'],
  ['S2', 'S5'],
  ['S4', 'S5'],
  ['S3', 'S6'],
  ['S4', 'S6'],
  ['S4', 'S7'],
  ['S5', 'S7'],
  ['S6', 'S7'],
  ['D3', 'S3'],
  ['D5', 'S6'],
  // Volcano
  ['J1', 'Y1'],
  ['J3', 'Y1'],
  ['S5', 'Y3'],
  ['Y1', 'Y2'],
  ['Y1', 'Y3'],
  ['Y2', 'Y3'],
  ['Y2', 'Y4'],
  ['Y3', 'Y4'],
  ['Y2', 'Y5'],
  ['Y4', 'Y5', { hairpins: true }],
  ['Y4', 'Y6', { hairpins: true }],
  ['Y3', 'Y6'],
  // The Moon, from the hanging garden of the clouds
  ['C3', 'C6'],
  ['C4', 'C6'],
  ['C6', 'X1'],
  ['C6', 'X2'],
  ['X1', 'X2'],
  ['X1', 'X3'],
  ['X2', 'X3'],
  ['X1', 'X4'],
  ['X3', 'X4'],
  ['X3', 'X5'],
  ['X2', 'X5'],
  ['X4', 'X6'],
  ['X5', 'X6'],
  // Reef: the sunken city
  ['U2', 'U5'],
  ['U3', 'U5'],
  // Ways round: they close the long loops, so that a ride comes home by another road.
  ['L10', 'K3', { bends: 0.4 }],
  ['K6', 'K2'],
  ['C5', 'C1'],
  ['C5', 'L5'],
  ['L2', 'L6'],
  ['L3', 'L4'],
  ['I4', 'F5'],
  ['F5', 'H1'],
  ['F5', 'F2'],
  ['H4', 'H3'],
  ['H7', 'H6'],
  ['M1', 'S1'],
  ['M1', 'M3'],
  ['M5', 'J0'],
  ['S7', 'Y6', { bends: 0.3 }],
  ['R6', 'R3'],
  ['R6', 'V3'],
  ['X6', 'X3'],
];

export const WORLD: World = {
  nodes: NODES.map(([id, x, y, z, region, name]): WorldNode => ({
    id,
    x: x * 1000,
    y: y * 1000,
    z,
    region,
    name,
  })),
  roads: ROADS.map(([from, to, extra]): WorldRoad => ({ id: `${from}-${to}`, from, to, ...extra })),
};

/** Lookups over a world, built once. */
export class WorldIndex {
  private readonly nodes = new Map<string, WorldNode>();
  private readonly roads = new Map<string, WorldRoad>();
  private readonly byNode = new Map<string, WorldRoad[]>();

  constructor(readonly world: World = WORLD) {
    for (const n of world.nodes) {
      this.nodes.set(n.id, n);
      this.byNode.set(n.id, []);
    }
    for (const r of world.roads) {
      this.roads.set(r.id, r);
      this.byNode.get(r.from)?.push(r);
      this.byNode.get(r.to)?.push(r);
    }
  }

  node(id: string): WorldNode | undefined {
    return this.nodes.get(id);
  }

  road(id: string): WorldRoad | undefined {
    return this.roads.get(id);
  }

  /** The roads leaving a place. */
  roadsAt(nodeId: string): readonly WorldRoad[] {
    return this.byNode.get(nodeId) ?? [];
  }

  /** The other end of `road` seen from `nodeId`. */
  otherEnd(road: WorldRoad, nodeId: string): WorldNode {
    return this.nodes.get(road.from === nodeId ? road.to : road.from)!;
  }
}

export const WORLD_INDEX = new WorldIndex();
