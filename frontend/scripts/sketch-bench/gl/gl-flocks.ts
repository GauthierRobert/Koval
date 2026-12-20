/**
 * Birds on the fields that fly up as the rider comes. Where each flock sits is planted with
 * the stage (`plantFlocks`, in the worker); its flight is worked out on the page each frame
 * (`flyBirds`) from the moment the rider came near: a few dozen small cards in pencil, drawn
 * into the ink layer like the tufts.
 */
import {
  Course,
  Terrain,
  elevationAt,
  lateralAt,
  lookAt,
  onSideRoad,
  terrainAt,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-course';
import type { ArtCell } from './gl-art';
import { wet } from './gl-landscape';
import { CARD_FLOATS } from './gl-mesh';
import { Places, builtOver, groundAt, townAt } from './gl-places';
import { hash2 } from './gl-solids';

/** Per flock: ride distance, lateral, height of the ground, seed (0..1). */
export const FLOCK_FLOATS = 4;
/** One flock at most in each stretch this long (on a grid of the ride: the same in every stage). */
const FLOCK_CELL_M = 380;
/** They take off when the rider is this close. */
const SCARE_M = 42;
/** Seconds of flight drawn; by then they are specks in the sky. */
const FLIGHT_S = 9;
export const MAX_BIRDS = 96;
const BIRD_ID = 9100;

/** The bird drawings on the ink sheet (see `bakeTufts`). */
export interface BirdCells {
  sit: ArtCell;
  peck: ArtCell;
  up: ArtCell;
  down: ArtCell;
}

/** Flocks on open ground along the course: not in towns, on water, rock or side roads. */
export function plantFlocks(course: Course, places: Places): Float32Array {
  const out: number[] = [];
  const first = Math.floor(course.origin / FLOCK_CELL_M) + 1;
  for (let c = first; (c + 1) * FLOCK_CELL_M < course.length; c++) {
    // About two stretches in three have one.
    if (hash2(c, 4710) > 0.68) continue;
    const d = c * FLOCK_CELL_M + 0.8 * FLOCK_CELL_M * hash2(c, 4711);
    const side = hash2(c, 4712) < 0.5 ? -1 : 1;
    const lat = side * (11 + 26 * hash2(c, 4713));
    const look = lookAt(course, d);
    if (look.airless || terrainAt(course, d) >= Terrain.Rock || wet(look, lat)) continue;
    if (townAt(places, d) || builtOver(places, d, lat, 8) || onSideRoad(course, d, lat, 4))
      continue;
    if (places.rivers.some((r) => Math.abs(r.d - d) < r.half + r.amp * 3 + 30)) continue;
    out.push(d, lat, groundAt(course, places, d, lat), hash2(c, 4714));
  }
  return new Float32Array(out);
}

/**
 * Writes the birds in sight into `out` (CARD_FLOATS each) and returns how many. `scared`
 * keeps the moment each flock took off (by its distance), across frames and stages.
 */
export function flyBirds(
  flocks: Float32Array,
  course: Course,
  driftOrigin: number,
  riderD: number,
  time: number,
  cells: BirdCells,
  scared: Map<number, number>,
  out: Float32Array,
  scale = 1,
): number {
  let n = 0;
  for (let f = 0; f < flocks.length; f += FLOCK_FLOATS) {
    const d = flocks[f];
    if (d < riderD - 160 || d > riderD + 260) continue;
    const lat = flocks[f + 1];
    const ground = flocks[f + 2];
    const seed = flocks[f + 3];
    if (!scared.has(d) && riderD > d - SCARE_M) scared.set(d, time);
    const fled = scared.get(d);
    if (fled !== undefined && time - fled > FLIGHT_S + 1) continue;
    const side = Math.sign(lat);
    const count = 5 + Math.floor(seed * 6);
    for (let i = 0; i < count && n < MAX_BIRDS; i++) {
      const r = (k: number) => hash2(Math.round(d * 7) + i * 31, 4800 + k);
      let dd = d + (r(0) - 0.5) * 6;
      let ll = lat + (r(1) - 0.5) * 5;
      let up = 0;
      let cell: ArtCell;
      let size: number;
      // A staggered take-off: the nearest first, the rest a moment after.
      const tau = fled === undefined ? -1 : time - fled - r(2) * 0.6;
      if (tau < 0) {
        // On the ground, pecking now and then.
        cell = (time * 0.8 + r(3) * 5) % 1 < 0.22 ? cells.peck : cells.sit;
        // Drawn larger than life, as a sketch does: a real crow is a speck at this distance.
        size = 0.85;
      } else {
        if (tau > FLIGHT_S) continue;
        // Up and away from the road, and on ahead a little: quick at first, then gliding.
        ll += side * (2.2 * tau + 0.3 * tau * tau) * (0.7 + 0.6 * r(4));
        dd += (2.5 + 3 * r(5)) * tau;
        up = Math.min(45, (1.1 + 0.5 * r(6)) * tau + 0.5 * tau * tau);
        const beat = Math.sin(time * (13 + 5 * r(7)) + i * 1.7);
        // Wings beating hard to lift off, then a beat now and then between glides.
        const gliding = tau > 2.5 && Math.sin(time * 1.3 + i) > 0.2;
        cell = gliding || beat > 0 ? cells.up : cells.down;
        size = 1.6;
      }
      const mpu = (size * scale) / 100;
      const flip = r(8) < 0.5;
      out.set(
        [
          dd - course.origin,
          lateralAt(course, dd) - driftOrigin,
          elevationAt(course, dd),
          ll,
          (flip ? -cell.box[2] : cell.box[0]) * mpu,
          -cell.box[3] * mpu,
          (flip ? -cell.box[0] : cell.box[2]) * mpu,
          -cell.box[1] * mpu,
          flip ? cell.u1 : cell.u0,
          cell.v0,
          flip ? cell.u0 : cell.u1,
          cell.v1,
          ground + up,
          BIRD_ID + (n % 800),
          0,
          0,
        ],
        n * CARD_FLOATS,
      );
      n++;
    }
  }
  // Forget the flocks left far behind.
  for (const d of scared.keys()) if (d < riderD - 400) scared.delete(d);
  return n;
}
