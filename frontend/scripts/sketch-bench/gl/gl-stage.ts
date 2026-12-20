/**
 * A stage: everything the renderer draws for one course (the ground grid, the drawings'
 * cards, the hedges, roadside, towns and bridges with their shadows, the pencil tufts),
 * built from the course alone. Building one takes a large part of a second on a phone, so it
 * runs in a worker (gl-stage-worker.ts) while the previous stage is still drawn, and the
 * renderer swaps them when the new one is on the GPU: no frame ever waits for it.
 *
 * Pure: no DOM, no GL. The same function runs on the page when no worker is available.
 */
import { placeWonders } from './gl-wonders';
import type { Course } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-course';
import type { ArtCell } from './gl-art';
import { SOLID_FLOATS, SolidMesh, TuftCells, buildSolids, plantTufts } from './gl-landscape';
import { Places, findPlaces, placeScenery } from './gl-places';
import { Cards, GroundMesh, buildGround, buildScenery } from './gl-mesh';
import { plantFlocks } from './gl-flocks';

export type Sun = readonly [number, number, number] | null;

export interface StageInput {
  course: Course;
  cells: ReadonlyMap<string, ArtCell>;
  tuftCells: TuftCells;
  /** The places of the stage before, so a town astride both is found the same. */
  prev: Places;
  rich: boolean;
  sun: Sun;
}

/** A solid mesh with its triangles sorted by the nearest distance each reaches (`ds`). */
export interface SortedSolids {
  vertices: Float32Array;
  indices: Uint32Array;
  ds: Float32Array;
}

export interface StageData {
  places: Places;
  mesh: GroundMesh;
  cards: Cards;
  solids: SortedSolids;
  shadows: SortedSolids;
  tufts: Cards;
  /** Birds sitting on the fields (gl-flocks: FLOCK_FLOATS each). */
  flocks: Float32Array;
  /** Milliseconds by part, for the bench. */
  ms: Record<string, number>;
}

/** What a stage depends on besides the course: a new sun or detail builds it again. */
export function stageKey(course: Course, sun: Sun, rich: boolean): string {
  return `${course.id}|${course.origin}|${course.length}|${String(sun)}|${rich}`;
}

function sortSolids(mesh: SolidMesh): SortedSolids {
  const { vertices: v, indices } = mesh;
  const tris = indices.length / 3;
  const near = new Float32Array(tris);
  for (let t = 0; t < tris; t++)
    near[t] = Math.min(
      v[indices[t * 3] * SOLID_FLOATS],
      v[indices[t * 3 + 1] * SOLID_FLOATS],
      v[indices[t * 3 + 2] * SOLID_FLOATS],
    );
  const order = new Uint32Array(tris);
  for (let t = 0; t < tris; t++) order[t] = t;
  order.sort((a, b) => near[a] - near[b]);
  const sorted = new Uint32Array(indices.length);
  const ds = new Float32Array(tris);
  for (let to = 0; to < tris; to++) {
    const from = order[to];
    sorted[to * 3] = indices[from * 3];
    sorted[to * 3 + 1] = indices[from * 3 + 1];
    sorted[to * 3 + 2] = indices[from * 3 + 2];
    ds[to] = near[from];
  }
  return { vertices: v, indices: sorted, ds };
}

export function buildStage(input: StageInput): StageData {
  const { course, cells, tuftCells, prev, rich, sun } = input;
  const ms: Record<string, number> = {};
  const timed = <T>(what: string, run: () => T): T => {
    const t0 = performance.now();
    const out = run();
    ms[what] = performance.now() - t0;
    return out;
  };
  const places = timed('places', () => findPlaces(course, prev));
  const mesh = timed('ground', () => buildGround(course, places));
  const cards = timed('cards', () => {
    const has = (k: string) => cells.has(k);
    const scenery = [
      ...placeScenery(course, places, has),
      ...placeWonders(course, places, has),
    ].sort((a, b) => a.d - b.d);
    // Plants are drawn facing away from the sun: flipped when it stands on the right.
    return buildScenery(
      course,
      cells,
      mesh.driftOrigin,
      rich,
      places,
      scenery,
      (sun?.[0] ?? 0) > 0.15,
    );
  });
  const built = timed('solids', () =>
    buildSolids(course, mesh.driftOrigin, cells, places, sun, cards.canopies),
  );
  const solids = timed('sort', () => sortSolids(built.solids));
  const shadows = sortSolids(built.shadows);
  const tufts = timed('tufts', () => plantTufts(course, mesh.driftOrigin, tuftCells, places));
  const flocks = plantFlocks(course, places);
  return { places, mesh, cards, solids, shadows, tufts, flocks, ms };
}

/** The buffers a worker hands over without copying. */
export function stageTransfers(d: StageData): Transferable[] {
  const arrays = [
    d.mesh.vertices,
    d.mesh.indices,
    d.cards.data,
    d.cards.ds,
    d.solids.vertices,
    d.solids.indices,
    d.solids.ds,
    d.shadows.vertices,
    d.shadows.indices,
    d.shadows.ds,
    d.tufts.data,
    d.tufts.ds,
    d.flocks,
  ];
  return [...new Set(arrays.map((a) => a.buffer as ArrayBuffer))];
}

export interface StageRequest {
  id: number;
  input: StageInput;
}

export interface StageReply {
  id: number;
  data?: StageData;
  error?: string;
}
