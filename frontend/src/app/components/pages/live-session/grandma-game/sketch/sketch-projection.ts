/**
 * The sketch world's camera: where a point of the road lands on screen. Seen from behind the
 * riders, with the screen centred on the road under the player. Everything here is a plain
 * function of the distances involved, so the picture moves continuously as the rider does.
 * Pure: no canvas.
 */
import {
  Course,
  Terrain,
  cobbledAt,
  curvatureAt,
  elevationAt,
  headingAt,
  lateralAt,
  terrainAt,
} from './sketch-course';
import { CameraPose, RELIEF } from './sketch-world';

export const STRIP_M = 6;
/** Focal length in halves of the larger screen side (≈ 80° across a landscape screen). */
export const FOCAL = 1.2;
/** The sharpest lean a rider takes in a bend, radians. */
const MAX_LEAN = 0.3;

/** A road cross-section on screen. */
export interface Slice {
  d: number;
  z: number;
  /** Pixels per metre at this distance. */
  s: number;
  x: number;
  y: number;
  /** Lowest screen y of the ground nearer than this slice: what lies below it is hidden. */
  clip: number;
  terrain: Terrain;
  cobbled: boolean;
}

export interface Camera {
  course: Course;
  riderD: number;
  camY: number;
  pose: CameraPose;
  width: number;
  height: number;
  /** How far the road is drawn, metres. */
  drawM: number;
}

/**
 * On a screen wider than this (width over height) the picture stops growing with the width
 * and shows more country on the sides instead. Sized by the width alone, the riders of a
 * phone held sideways or of a 21:9 monitor were so large that their wheels sat at the very
 * bottom of the screen, behind the dials.
 */
const WIDEST_ZOOM = 16 / 9;

export function focalPx(width: number, height: number): number {
  return (Math.min(Math.max(width, height), height * WIDEST_ZOOM) / 2) * FOCAL;
}

/** Where the middle of the road at distance `d` is on screen, and its scale there. */
export function placeOnRoad(
  cam: Camera,
  d: number,
): { x: number; y: number; z: number; s: number } {
  const { course, riderD, width: W, height: H } = cam;
  const camD = riderD - cam.pose.back;
  const z = d - camD;
  const s = focalPx(W, H) / Math.max(0.5, z);
  // Sideways, relative to the road under the player, looking along the road at the camera.
  const side =
    lateralAt(course, d) - lateralAt(course, riderD) - headingAt(course, camD) * (d - riderD);
  const y = H * cam.pose.horizon + (cam.camY - elevationAt(course, d) * RELIEF) * s;
  return { x: W / 2 + side * s, y, z, s };
}

/** Road slices from the camera to the horizon, with the hidden-by-a-crest bound. */
export function projectRoad(cam: Camera): Slice[] {
  const { course } = cam;
  const camD = cam.riderD - cam.pose.back;
  const out: Slice[] = [];
  let clip = cam.height;
  // A slice just in front of the camera, then one per strip: the road reaches the bottom.
  // Strips lengthen with distance (a far strip is a pixel tall), on a fixed grid so they
  // do not shimmer as the camera moves. A shorter road (slow machine) lengthens them sooner.
  const near = cam.drawM / 10;
  const mid = cam.drawM / 3;
  const ds = [camD + 1];
  for (let d = Math.ceil((camD + 1.001) / STRIP_M) * STRIP_M; d < camD + cam.drawM;) {
    ds.push(d);
    const z = d - camD;
    const step = z < near ? STRIP_M : z < mid ? STRIP_M * 2 : STRIP_M * 4;
    d = Math.floor(d / step) * step + step;
  }
  for (const d of ds) {
    const p = placeOnRoad(cam, d);
    out.push({ d, ...p, clip, terrain: terrainAt(course, d), cobbled: cobbledAt(course, d) });
    clip = Math.min(clip, p.y);
  }
  return out;
}

/**
 * How much a rider at `d` leans into the bend, radians: positive tips the head to the right
 * of the screen, which is where the road goes when its curvature is positive.
 */
export function leanAt(course: Course, d: number, speed: number): number {
  const lean = curvatureAt(course, d) * speed * speed * 0.1;
  return Math.max(-MAX_LEAN, Math.min(MAX_LEAN, lean));
}
