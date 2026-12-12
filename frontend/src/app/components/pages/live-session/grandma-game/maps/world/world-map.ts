/**
 * The map of the world: where its places are and which roads join them. Places are given in
 * kilometres (east, north) and metres of elevation; roads only say which two places they
 * join: their bends, hairpins and hills are designed from the regions they cross
 * (road-design.ts). To grow the world, add places and roads here.
 *
 *            Pack ice (north)          Kingdom of the clouds
 *        Fjords   Glacier ──────── Alps ──┘
 *        Polder   Ardennes ─────── Alps
 *        Riviera  Tuscany ──────── Mesa ─── Jungle
 *        Reef (under the sea)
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
  // Fjords: a harbour, waterfalls and a high road.
  ['F1', 0, 38, 5, 'fjord', 'Havnvik'],
  ['F2', 5, 42, 180, 'fjord', 'Steinfoss'],
  ['F3', 1, 47, 60, 'fjord', 'Ørnefjell'],
  ['F4', 7, 49, 20, 'fjord', 'Bryggen'],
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
  ['A2', 17, 31, 380, 'ardennes', 'Roche-aux-Faucons'],
  ['A3', 24, 24, 300, 'ardennes', 'Stockeu'],
  ['A4', 19, 20, 220, 'ardennes', 'La Redoute'],
  ['A5', 26, 33, 420, 'ardennes', 'Wanne'],
  // Alps: valleys, cols and a road to the sky.
  ['L1', 31, 30, 700, 'alpine', 'Valbelle'],
  ['L2', 34, 36, 1150, 'alpine', 'Les Mélèzes'],
  ['L3', 38, 33, 1600, 'alpine', 'Col des Marmottes'],
  ['L4', 33, 42, 1400, 'alpine', 'Lac Bleu'],
  ['L5', 40, 42, 2050, 'alpine', 'Col du Ciel'],
  ['L6', 40, 27, 1100, 'alpine', 'Pierrefeu'],
  ['L7', 27, 47, 1500, 'alpine', 'Combe Froide'],
  // Kingdom of the clouds: golden roads over the cloud sea.
  ['C1', 43, 46, 2400, 'clouds', 'Porte des Nuées'],
  ['C2', 48, 49, 2650, 'clouds', 'Arc-en-Ciel'],
  ['C3', 52, 45, 2800, 'clouds', 'Cumulonimbe'],
  ['C4', 47, 53, 2550, 'clouds', 'Île Flottante'],
  ['C5', 38, 54, 2100, 'clouds', 'Escalier des Brumes'],
  // Tuscany: cypress lanes and hill towns.
  ['T1', 14, 14, 320, 'toscana', 'San Cipresso'],
  ['T2', 20, 11, 450, 'toscana', 'Montevino'],
  ['T3', 25, 15, 280, 'toscana', "Poggio d'Oro"],
  ['T4', 17, 7, 180, 'toscana', 'Val di Grano'],
  // Riviera: the corniche above the sea.
  ['R1', 2, 6, 5, 'riviera', 'Port-Azur'],
  ['R2', 7, 4, 60, 'riviera', 'Cap Soleil'],
  ['R3', 9, 9, 220, 'riviera', 'Les Lavandes'],
  ['R4', -2, 9, 30, 'riviera', 'Calanque'],
  ['R5', 1, 15, 10, 'riviera', 'Plage-Dorée'],
  // The reef: a glass tunnel leads under the sea.
  ['U1', 0, 1, -12, 'reef', 'Tunnel de Verre'],
  ['U2', -5, -3, -35, 'reef', 'Jardin de Corail'],
  ['U3', 2, -6, -55, 'reef', "L'Épave"],
  ['U4', 6, -2, -25, 'reef', 'Grotte Bleue'],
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
  ['P2', 'A1'],
  ['P4', 'A2'],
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
  // Ardennes
  ['A1', 'A2'],
  ['A2', 'A5'],
  ['A1', 'A4'],
  ['A4', 'A3'],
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
  // Riviera
  ['R1', 'R2'],
  ['R2', 'R3'],
  ['R3', 'R1'],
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
