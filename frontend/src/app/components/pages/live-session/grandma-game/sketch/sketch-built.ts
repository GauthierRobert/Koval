/**
 * Draws what the road goes through, under and over (see `RoadFeature`): a tunnel's mouth in
 * its hill and the vault inside with its lamps, a road or a railway crossing over on its
 * deck, a stone viaduct, a town gate, the railings of a bridge (the water is the ground's,
 * see `groundLook`), the houses of a village street with bunting across it.
 *
 * Each is cut into pieces that stand at a distance along the road: the renderer paints them
 * far to near together with what stands by the road (`pieces` gives them sorted, farthest
 * first), so a house hides the tree behind it and the tree in front of it hides the house.
 * Flat fills and a few ink lines, nothing baked: a structure costs the pixels it covers,
 * and it covers what would have been painted anyway (fields, sky).
 */
import { Course, CourseFeature, House, ROAD_HALF_M, featureAt } from './sketch-course';
import { INK, Ctx, hash, mix } from './sketch-ink';
import type { Look } from './sketch-looks';
import { VERGE_M } from './sketch-land';
import { Camera, placeOnRoad } from './sketch-projection';
import {
  GATE_ARCH,
  GROUND_FLOOR_M,
  FLOOR_M,
  HILL_HALF_M,
  PORTAL_RING,
  ShapePoint,
  TUNNEL_ARCH,
  TUNNEL_CROWN_M,
  TUNNEL_HALF_M,
  battlements,
  gate,
  heightOn,
  portalHill,
  viaduct,
  vault,
} from './sketch-structures';

/** A point of the road on screen: where its middle is and how many px a metre is there. */
interface At {
  x: number;
  y: number;
  z: number;
  s: number;
}

/** What a piece needs of the renderer. */
export interface BuiltScene {
  ctx: Ctx;
  cam: Camera;
  course: Course;
  /** Distance of the camera, and of the end of the drawn road. */
  camD: number;
  endD: number;
  time: number;
  /** The look at `d`, in the light of the hour. */
  lookAt: (d: number) => Look;
  /** A colour in the light of the hour, faded into the haze `z` metres away. */
  paint: (colour: string, z: number) => string;
  /** How much of a thing `z` metres away the haze leaves (1 near, 0 gone). */
  haze: (z: number) => number;
  /** Paints `draw` limited to what the nearer ground leaves visible at `d`. */
  crest: (d: number, footY: number, draw: () => void) => void;
  /** Draws the windows and the lamps (the full picture: `Detail.extras`). */
  extras: boolean;
  /** The vault around the lens is drawn on its own, after the rest (see `tunnelView`). */
  vaultLater?: boolean;
}

export interface Piece {
  d: number;
  draw: () => void;
}

/** The walls of a tunnel, near and far, and its lamps. */
const TUNNEL_LINING = '#77716a';
const TUNNEL_DARK = '#1f1d1b';
const LAMP = '#ffd98a';
const LAMP_EVERY_M = 18;
/** A tunnel is drawn ring by ring every this many metres near the lens, coarser farther. */
const RING_M = 6;
const CONCRETE = '#b9b4aa';
const DECK_UNDER = '#6e6a63';
const STEEL = '#5c6670';
const RAIL_POST_M = 2.4;
const RAIL_H = 1.05;
const WINDOW = '#3d4a5a';
const WINDOW_LIT = '#f6d68a';
const DOOR = '#4a3428';
const BUNTING = ['#d8452f', '#f2c230', '#3f7fbf', '#5c8f55', '#f6f1e6'];
/** Bunting across the street near the middle of a village, this far apart. */
const BUNTING_EVERY_M = 32;
const BUNTING_OVER_M = 130;
/** Windows are drawn when they are at least this many px wide. */
const WINDOW_PX = 2.2;
/** Houses farther than this are not drawn: the street has melted into the haze. */
const HOUSES_SEEN_M = 520;

const at = (p: At, lat: number, h: number): [number, number] => [p.x + lat * p.s, p.y - h * p.s];

function trace(ctx: Ctx, pts: readonly (readonly [number, number])[], close = true): void {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

function shape(p: At, outline: readonly ShapePoint[], dx = 0): [number, number][] {
  return outline.map(([lat, h]) => at(p, lat + dx, h));
}

function inkWidth(s: number): number {
  return Math.min(2.6, Math.max(0.6, s * 0.045));
}

/** The distances a vault is cut at between `near` and `far`: closer rings nearer the lens. */
function rings(near: number, far: number, camD: number): number[] {
  const out = [far];
  for (let d = Math.floor(far / RING_M) * RING_M; d > near;) {
    if (d < far) out.push(d);
    const z = d - camD;
    const step = z < 60 ? RING_M : z < 200 ? RING_M * 2 : RING_M * 4;
    d = Math.ceil(d / step) * step - step;
  }
  out.push(near);
  return out;
}

/**
 * The inside of a vault from `far` to `near` (distances): its walls and ceiling band by band,
 * the road darker under it, lamps along the crown. `outline`: the cross-section.
 */
function drawVault(
  sc: BuiltScene,
  outline: readonly ShapePoint[],
  near: number,
  far: number,
  lining: string,
  lamps: boolean,
  capped: boolean,
): void {
  const { ctx, cam, camD } = sc;
  const ds = rings(near, far, camD);
  const half = outline[outline.length - 1][0];
  let prev = placeOnRoad(cam, ds[0]);
  if (capped) {
    // The tunnel goes on beyond what is drawn: its far end is dark, not a window on fields.
    ctx.fillStyle = sc.paint(TUNNEL_DARK, 0);
    ctx.beginPath();
    trace(ctx, shape(prev, outline));
    ctx.fill();
  }
  for (let i = 1; i < ds.length; i++) {
    const p = placeOnRoad(cam, ds[i]);
    const z = p.z;
    // Light falls off into the tunnel; a band in two, the rings of the lining.
    const ring = Math.floor(ds[i] / (RING_M * 2)) % 2 ? 0.06 : 0;
    const dark = Math.min(0.78, 0.3 + z / 160 + ring);
    ctx.fillStyle = sc.paint(mix(lining, TUNNEL_DARK, dark), 0);
    ctx.beginPath();
    trace(ctx, [...shape(p, outline), ...shape(prev, outline).reverse()]);
    ctx.fill();
    // The road under the vault, in its shade.
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = TUNNEL_DARK;
    ctx.beginPath();
    trace(ctx, [at(p, -half, 0), at(p, half, 0), at(prev, half, 0), at(prev, -half, 0)]);
    ctx.fill();
    ctx.globalAlpha = 1;
    prev = p;
  }
  if (!sc.extras || !lamps) return;
  // A lamp on the crown every few metres, and the line of them glowing down the tunnel.
  ctx.fillStyle = LAMP;
  const top = TUNNEL_CROWN_M - 0.25;
  for (let d = Math.floor(far / LAMP_EVERY_M) * LAMP_EVERY_M; d > near; d -= LAMP_EVERY_M) {
    const p = placeOnRoad(cam, d);
    const [x, y] = at(p, 0, top);
    const w = Math.max(1, p.s * 0.7);
    const h = Math.max(0.8, p.s * 0.18);
    ctx.globalAlpha = Math.min(1, 0.4 + 30 / Math.max(1, p.z));
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    for (const side of [-1, 1]) {
      const [lx, ly] = at(p, side * (TUNNEL_HALF_M - 0.05), 3.1);
      ctx.fillRect(lx - h / 2, ly - w / 4, h, w / 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** The hill around a tunnel's mouth, its stone ring, and the inside seen through it. */
function tunnelPieces(sc: BuiltScene, f: CourseFeature, out: Piece[]): void {
  const { camD, endD, cam } = sc;
  if (f.from > endD || f.to < camD + 1) return;
  const far = Math.min(f.to, endD);
  const capped = f.to > endD;
  const look = sc.lookAt(f.from);
  const rocky = look.rock[0];
  const lining = mix(TUNNEL_LINING, rocky, 0.35);
  if (camD + 1 >= f.from) {
    if (sc.vaultLater) return;
    // In the tunnel: the vault from here to its end (or as far as it is drawn).
    out.push({
      d: camD + 1,
      draw: () => drawVault(sc, TUNNEL_ARCH, camD + 1, far, lining, true, capped),
    });
    return;
  }
  out.push({
    d: f.from,
    draw: () => {
      const p = placeOnRoad(cam, f.from);
      sc.crest(f.from, p.y, () => {
        const ctx = sc.ctx;
        drawVault(sc, TUNNEL_ARCH, f.from, far, lining, true, capped);
        const hill = portalHill(f.seed);
        const z = p.z;
        const terrain = look.slopes[Math.floor(hash(f.seed) * look.slopes.length)];
        const face = mix(terrain, rocky, 0.45);
        const ring = shape(p, PORTAL_RING);
        // The hill, with the ring cut out of it.
        ctx.fillStyle = sc.paint(mix(face, '#3c4a5c', 0.12), z);
        ctx.beginPath();
        trace(ctx, shape(p, hill));
        trace(ctx, ring);
        ctx.fill('evenodd');
        // Its shaded flank and the rock showing through near the mouth.
        ctx.fillStyle = sc.paint(mix(face, '#3c4a5c', 0.28), z);
        ctx.beginPath();
        const flank = hill.filter(([x]) => x >= HILL_HALF_M * 0.15);
        trace(ctx, [at(p, HILL_HALF_M * 0.15, 0), ...shape(p, flank)]);
        ctx.fill();
        // The rock the mouth was cut into, and the hill's own strokes of pen.
        ctx.fillStyle = sc.paint(mix(rocky, '#3c4a5c', 0.1), z);
        ctx.beginPath();
        const w = TUNNEL_HALF_M;
        trace(ctx, [
          at(p, -w - 9, 0),
          at(p, -w - 4.5, TUNNEL_CROWN_M + 3.5 + hash(f.seed + 5) * 3),
          at(p, w + 4, TUNNEL_CROWN_M + 3 + hash(f.seed + 6) * 3),
          at(p, w + 8, 0),
        ]);
        trace(ctx, ring);
        ctx.fill('evenodd');
        if (sc.extras) {
          ctx.strokeStyle = INK;
          ctx.globalAlpha = 0.28 * sc.haze(z);
          ctx.lineWidth = Math.max(0.5, inkWidth(p.s) * 0.6);
          ctx.beginPath();
          for (let k = 0; k < 26; k++) {
            const lat = (hash(f.seed + k * 3) * 2 - 1) * HILL_HALF_M * 0.85;
            const top = heightOn(hill, lat);
            const h = top * (0.15 + 0.75 * hash(f.seed + k * 7));
            const [x, y] = at(p, lat, h);
            const len = p.s * (2 + hash(f.seed + k * 11) * 3);
            ctx.moveTo(x, y);
            ctx.lineTo(x + len, y - len * 0.35);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        // The stone ring, with the vault's opening cut out of it.
        ctx.fillStyle = sc.paint(mix(CONCRETE, rocky, 0.3), z);
        ctx.beginPath();
        trace(ctx, ring);
        trace(ctx, shape(p, TUNNEL_ARCH));
        ctx.fill('evenodd');
        ctx.strokeStyle = INK;
        ctx.lineWidth = inkWidth(p.s);
        ctx.globalAlpha = sc.haze(z);
        ctx.beginPath();
        trace(ctx, shape(p, hill).slice(1, -1), false);
        trace(ctx, ring, false);
        trace(ctx, shape(p, TUNNEL_ARCH), false);
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
    },
  });
}

/** What the lens sees from inside a tunnel (see `tunnelView`). */
export interface TunnelView {
  /** Limits what is painted next to the floor of the tunnel and its far opening. */
  clip: () => void;
  /** The vault, from the lens to the far end. */
  draw: () => void;
}

/**
 * From deep in a tunnel only its floor and its far opening show anything but the vault: the
 * fields, the hills and the sky are painted there only (`clip`), the vault after (`draw`).
 */
export function tunnelView(sc: BuiltScene): TunnelView | null {
  const { course, camD, endD, cam, ctx } = sc;
  const f = featureAt(course, camD, ['tunnel']);
  if (!f || camD + 1 < f.from || f.to <= camD + 2) return null;
  const far = Math.min(f.to, endD);
  const capped = f.to > endD;
  const lining = mix(TUNNEL_LINING, sc.lookAt(f.from).rock[0], 0.35);
  return {
    clip: () => {
      const half = TUNNEL_HALF_M + 0.5;
      const ps = rings(camD + 1, far, camD).map((d) => placeOnRoad(cam, d));
      const floor = [...ps.map((p) => at(p, -half, 0)), ...ps.map((p) => at(p, half, 0)).reverse()];
      ctx.beginPath();
      addLoop(ctx, floor);
      if (!capped) addLoop(ctx, shape(placeOnRoad(cam, far), TUNNEL_ARCH, 0));
      ctx.clip();
    },
    draw: () => drawVault(sc, TUNNEL_ARCH, camD + 1, far, lining, true, capped),
  };
}

/** A closed loop wound one way whatever its order (so that loops add up in a clip). */
function addLoop(ctx: Ctx, pts: [number, number][]): void {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    area += x0 * y1 - x1 * y0;
  }
  trace(ctx, area < 0 ? [...pts].reverse() : pts);
}

/** A road or a railway on its deck across the road, on pillars. */
function overpassPieces(sc: BuiltScene, f: CourseFeature, out: Piece[]): void {
  const { camD, endD, cam } = sc;
  const depth = 9;
  if (f.from > endD || f.from + depth < camD + 1) return;
  const under = 5.3;
  const top = 6.6;
  const reach = 120;
  out.push({
    d: f.from,
    draw: () => {
      const ctx = sc.ctx;
      const front = placeOnRoad(cam, Math.max(f.from, camD + 1));
      const back = placeOnRoad(cam, f.from + depth);
      const z = front.z;
      sc.crest(f.from, front.y, () => {
        // The underside, then the pillars, then the deck's face over them.
        ctx.fillStyle = sc.paint(DECK_UNDER, z);
        ctx.beginPath();
        trace(ctx, [
          at(back, -reach, under),
          at(back, reach, under),
          at(front, reach, under),
          at(front, -reach, under),
        ]);
        ctx.fill();
        const mid = placeOnRoad(cam, Math.max(f.from + depth / 2, camD + 1.2));
        ctx.fillStyle = sc.paint(mix(CONCRETE, DECK_UNDER, 0.25), z);
        for (const lat of [-(ROAD_HALF_M + 1.9), ROAD_HALF_M + 1.9, -18, 18, -36, 36]) {
          ctx.beginPath();
          trace(ctx, [
            at(mid, lat - 0.5, 0),
            at(mid, lat + 0.5, 0),
            at(mid, lat + 0.5, under),
            at(mid, lat - 0.5, under),
          ]);
          ctx.fill();
        }
        if (f.from < camD + 1) return;
        const deck = [
          at(front, -reach, under),
          at(front, reach, under),
          at(front, reach, top),
          at(front, -reach, top),
        ];
        ctx.fillStyle = sc.paint(CONCRETE, z);
        ctx.beginPath();
        trace(ctx, deck);
        ctx.fill();
        // Its earth ramps, down to the fields at either end.
        ctx.fillStyle = sc.paint(mix(sc.lookAt(f.from).verge, '#3c4a5c', 0.15), z);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          trace(ctx, [
            at(front, side * reach, top),
            at(front, side * (reach + 60), 0),
            at(front, side * reach, 0),
          ]);
          ctx.fill();
        }
        // The traffic up there: a car now and then, going one way or the other.
        const k = (sc.time * 9 + hash(f.seed) * 400) % 400;
        const car = k < 240 ? k - 120 : null;
        if (car !== null && sc.extras) {
          const lat = hash(f.seed + 1) < 0.5 ? car : -car;
          ctx.fillStyle = BUNTING[Math.floor(hash(f.seed + Math.floor(sc.time / 44)) * 4)];
          ctx.beginPath();
          trace(ctx, [
            at(front, lat - 2, top + 0.9),
            at(front, lat + 2, top + 0.9),
            at(front, lat + 2, top + 1.6),
            at(front, lat - 1.2, top + 1.6),
          ]);
          ctx.fill();
        }
        ctx.strokeStyle = INK;
        ctx.lineWidth = inkWidth(front.s);
        ctx.globalAlpha = sc.haze(z);
        ctx.beginPath();
        trace(ctx, deck);
        // The railing along its top.
        const rail = [at(front, -reach, top + 1), at(front, reach, top + 1)];
        trace(ctx, rail, false);
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
    },
  });
}

/** A stone viaduct across the valley, a railway on top: its arches, the road's one wider. */
function viaductPieces(sc: BuiltScene, f: CourseFeature, out: Piece[]): void {
  const { camD, endD, cam } = sc;
  const v = viaduct(f.seed);
  if (f.from > endD || f.from + v.depth < camD + 1) return;
  const look = sc.lookAt(f.from);
  const stone = f.stone ? mix(f.stone, '#b8ad98', 0.5) : mix('#c4b69c', look.rock[0], 0.3);
  const archOf = (a: { at: number; half: number }) =>
    vault(a.half, v.spring, v.spring + a.half, 7).map(([x, h]): ShapePoint => [x + a.at, h]);
  out.push({
    d: f.from,
    draw: () => {
      const ctx = sc.ctx;
      const near = Math.max(f.from, camD + 1);
      const front = placeOnRoad(cam, near);
      const z = front.z;
      sc.crest(f.from, front.y, () => {
        drawVault(sc, archOf(v.arches[0]), near, f.from + v.depth, stone, false, false);
        if (f.from < camD + 1) return;
        ctx.fillStyle = sc.paint(stone, z);
        ctx.beginPath();
        const body: ShapePoint[] = [
          [-v.half, 0],
          [v.half, 0],
          [v.half, v.height],
          [-v.half, v.height],
        ];
        trace(ctx, shape(front, body));
        const holes = v.arches.map((a) => shape(front, archOf(a)));
        for (const h of holes) trace(ctx, h);
        ctx.fill('evenodd');
        ctx.strokeStyle = INK;
        ctx.lineWidth = inkWidth(front.s);
        ctx.globalAlpha = sc.haze(z);
        ctx.beginPath();
        // The cornice and the parapet, and the arches' rings.
        trace(ctx, [at(front, -v.half, v.height - 1.2), at(front, v.half, v.height - 1.2)], false);
        trace(ctx, [at(front, -v.half, v.height), at(front, v.half, v.height)], false);
        for (const h of holes) trace(ctx, h, false);
        ctx.stroke();
        // A train going over, now and then.
        const k = (sc.time * 16 + hash(f.seed) * 900) % 900;
        if (k < 600 && sc.extras) {
          const head = k - 300;
          ctx.globalAlpha = sc.haze(z);
          for (let c = 0; c < 6; c++) {
            const lat = head - c * 13 * Math.sign(hash(f.seed + 2) - 0.5 || 1);
            ctx.fillStyle = c === 0 ? '#c0392b' : '#3f6f9f';
            ctx.beginPath();
            trace(ctx, [
              at(front, lat - 6, v.height + 0.3),
              at(front, lat + 6, v.height + 0.3),
              at(front, lat + 6, v.height + 3.4),
              at(front, lat - 6, v.height + 3.4),
            ]);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      });
    },
  });
}

/** A town gate: two towers either side of the gatehouse's arch, a wall either way. */
function gatePieces(sc: BuiltScene, f: CourseFeature, out: Piece[]): void {
  const { camD, endD, cam } = sc;
  const g = gate(f.seed);
  if (f.from > endD || f.from + g.depth < camD + 1) return;
  const stone = mix(f.stone ?? '#c4b69c', '#a39a8a', 0.45);
  out.push({
    d: f.from,
    draw: () => {
      const ctx = sc.ctx;
      const near = Math.max(f.from, camD + 1);
      const front = placeOnRoad(cam, near);
      const z = front.z;
      sc.crest(f.from, front.y, () => {
        drawVault(sc, GATE_ARCH, near, f.from + g.depth, stone, false, false);
        if (f.from < camD + 1) return;
        const t0 = g.towerAt - g.towerHalf;
        const t1 = g.towerAt + g.towerHalf;
        const outline: ShapePoint[] = [
          [-g.wallHalf, 0],
          ...battlements(-g.wallHalf, -t1, g.wall, g.merlon),
          ...battlements(-t1, -t0, g.tower, g.merlon),
          ...battlements(-t0, t0, g.wall + 2.5, g.merlon),
          ...battlements(t0, t1, g.tower, g.merlon),
          ...battlements(t1, g.wallHalf, g.wall, g.merlon),
          [g.wallHalf, 0],
        ];
        const face = shape(front, outline);
        const hole = shape(front, GATE_ARCH);
        ctx.fillStyle = sc.paint(stone, z);
        ctx.beginPath();
        trace(ctx, face);
        trace(ctx, hole);
        ctx.fill('evenodd');
        // The towers stand forward a little: a shade down the edge of each.
        ctx.fillStyle = sc.paint(mix(stone, '#3c4a5c', 0.22), z);
        for (const side of [-1, 1]) {
          const x = side * t1;
          ctx.beginPath();
          trace(ctx, [
            at(front, x, 0),
            at(front, x - side * 0.7, 0),
            at(front, x - side * 0.7, g.tower),
            at(front, x, g.tower),
          ]);
          ctx.fill();
        }
        ctx.strokeStyle = INK;
        ctx.lineWidth = inkWidth(front.s);
        ctx.globalAlpha = sc.haze(z);
        ctx.beginPath();
        trace(ctx, face.slice(1, -1), false);
        trace(ctx, hole, false);
        for (const side of [-1, 1]) {
          trace(ctx, [at(front, side * t0, 0), at(front, side * t0, g.tower)], false);
          trace(ctx, [at(front, side * t1, 0), at(front, side * t1, g.tower)], false);
        }
        ctx.stroke();
        // Arrow slits in the towers.
        ctx.fillStyle = INK;
        for (const side of [-1, 1])
          for (const h of [g.tower * 0.55, g.tower * 0.8]) {
            const [x, y] = at(front, side * g.towerAt, h);
            ctx.fillRect(
              x - front.s * 0.12,
              y - front.s * 0.6,
              Math.max(1, front.s * 0.24),
              front.s * 1.2,
            );
          }
        ctx.globalAlpha = 1;
      });
    },
  });
}

/**
 * A bridge's sides: the deck's edge over the water (or over the road below) and the railing
 * along it, one piece from its far end; a road crossing under a flyover, with a car on it.
 */
function bridgePieces(sc: BuiltScene, f: CourseFeature, out: Piece[]): void {
  const { camD, endD, cam } = sc;
  const near = Math.max(f.from, camD + 1);
  const far = Math.min(f.to, endD);
  if (far <= near) return;
  const edge = ROAD_HALF_M + VERGE_M - 0.25;
  out.push({
    d: far,
    draw: () => {
      const ctx = sc.ctx;
      const z = Math.max(1, near - camD);
      const look = sc.lookAt(f.from);
      const stone = f.kind === 'flyover' ? CONCRETE : mix('#b8ae9c', look.rock[0], 0.3);
      if (f.kind === 'flyover')
        sc.crest(far, placeOnRoad(cam, far).y, () => drawUnderRoad(sc, f, edge));
      const ds: number[] = [];
      for (let d = far; d > near; d -= RAIL_POST_M) ds.push(d);
      ds.push(near);
      const ps = ds.map((d) => placeOnRoad(cam, d));
      const p0 = ps[ps.length - 1];
      // Over a road the gap shows up to the railing (see `drawUnderRoad`).
      const span = f.kind === 'flyover' ? [] : ps;
      sc.crest(far, ps[0].y, () => {
        for (const side of [-1, 1]) {
          // The deck's edge: a band of stone below the road's level.
          ctx.fillStyle = sc.paint(mix(stone, '#3c4a5c', 0.2), z);
          ctx.beginPath();
          if (span.length)
            trace(ctx, [
              ...span.map((p) => at(p, side * (edge + 0.3), 0)),
              ...span.map((p) => at(p, side * (edge + 0.3), -1.1)).reverse(),
            ]);
          ctx.fill();
          ctx.strokeStyle = STEEL;
          ctx.globalAlpha = sc.haze(z);
          ctx.lineWidth = inkWidth(p0.s) * 0.9;
          ctx.beginPath();
          trace(
            ctx,
            ps.map((p) => at(p, side * edge, RAIL_H)),
            false,
          );
          trace(
            ctx,
            ps.map((p) => at(p, side * edge, RAIL_H * 0.5)),
            false,
          );
          for (const p of ps) {
            if (p.s < 1.2) continue;
            const [x, y] = at(p, side * edge, 0);
            ctx.moveTo(x, y);
            ctx.lineTo(x, y - RAIL_H * p.s);
          }
          ctx.stroke();
          // A stone post at each end of the bridge.
          ctx.fillStyle = sc.paint(stone, z);
          for (const d of [f.from, f.to]) {
            if (d < camD + 1.5 || d > endD) continue;
            const p = placeOnRoad(cam, d);
            const lat = side * (edge + 0.2);
            ctx.beginPath();
            trace(ctx, [
              at(p, lat - 0.35, 0),
              at(p, lat + 0.35, 0),
              at(p, lat + 0.35, 1.5),
              at(p, lat - 0.35, 1.5),
            ]);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      });
    },
  });
}

/** The road under a flyover: this far below the deck there, back up to the fields this far out. */
const UNDER_DEPTH_M = 5.5;
/** Half the width of the gap under a flyover: the road and a pavement each side. */
const UNDER_HALF_M = ROAD_HALF_M + 3.2;
const UNDER_RAMP_M = 45;
const UNDER_REACH_M = 420;
/** Across the road, metres out from the deck's edge: where the road under it is drawn. */
const UNDER_STEPS = [0, 2, 5, 9, 14, 20, 27, 35, 45];

/**
 * The road a flyover crosses, on each side of the deck: it comes over the fields and dips
 * down between its retaining walls to pass below, with a car on it. Cut at its near edge on
 * the level of the fields: what the lens sees of it over that edge.
 */
function drawUnderRoad(sc: BuiltScene, f: CourseFeature, edge: number): void {
  const { ctx, cam, camD } = sc;
  const mid = (f.from + f.to) / 2;
  const half = UNDER_HALF_M;
  if (mid - half < camD + 1.5) return;
  const far = placeOnRoad(cam, mid + half);
  const near = placeOnRoad(cam, mid - half);
  const roadFar = placeOnRoad(cam, mid + ROAD_HALF_M);
  const roadNear = placeOnRoad(cam, mid - ROAD_HALF_M);
  const look = sc.lookAt(mid);
  const z = Math.max(1, near.z);
  const depth = (out: number) => -UNDER_DEPTH_M * (1 - smoothStep(Math.min(1, out / UNDER_RAMP_M)));
  const k = (sc.time * 15 + hash(f.seed) * 500) % 500;
  const carLat = (k - 250) * (hash(f.seed + 3) < 0.5 ? 1 : -1);
  const wall = sc.paint(mix(CONCRETE, '#3c4a5c', 0.2), z);
  const kerb = sc.paint(mix(CONCRETE, '#3c4a5c', 0.4), z);
  const road = sc.paint(look.road, z);
  const line = sc.paint(mix(look.road, '#ffffff', 0.5), z);
  for (const side of [-1, 1]) {
    const lats = UNDER_STEPS.map((o) => side * (edge + 0.3 + o));
    lats.push(side * UNDER_REACH_M);
    const hs = UNDER_STEPS.map(depth);
    hs.push(0);
    ctx.save();
    ctx.beginPath();
    const lip = lats.map((l) => at(near, l, 0));
    const top = Math.min(...lip.map((q) => q[1])) - 1e4;
    trace(ctx, [...lip, [lip[lip.length - 1][0], top], [lip[0][0], top]]);
    ctx.clip();
    // The far retaining wall, facing the lens, from the road up to the fields.
    ctx.fillStyle = wall;
    ctx.beginPath();
    trace(ctx, [
      ...lats.map((l, i) => at(far, l, hs[i])),
      ...lats.map((l) => at(far, l, 0)).reverse(),
    ]);
    ctx.fill();
    ctx.fillStyle = kerb;
    ctx.beginPath();
    trace(ctx, [
      ...lats.map((l, i) => at(far, l, hs[i])),
      ...lats.map((l, i) => at(near, l, hs[i])).reverse(),
    ]);
    ctx.fill();
    ctx.fillStyle = road;
    ctx.beginPath();
    trace(ctx, [
      ...lats.map((l, i) => at(roadFar, l, hs[i])),
      ...lats.map((l, i) => at(roadNear, l, hs[i])).reverse(),
    ]);
    ctx.fill();
    const centre = placeOnRoad(cam, mid);
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(1, centre.s * 0.12);
    ctx.setLineDash([centre.s * 3, centre.s * 3]);
    ctx.beginPath();
    trace(
      ctx,
      lats.map((l, i) => at(centre, l, hs[i])),
      false,
    );
    ctx.stroke();
    ctx.setLineDash([]);
    if (sc.extras && Math.sign(carLat) === side && Math.abs(carLat) > edge + 2.5) {
      const out = Math.abs(carLat) - edge - 0.3;
      const h = depth(out);
      const pm = placeOnRoad(cam, mid + side * 1.6);
      ctx.fillStyle = sc.paint('#d8452f', z);
      ctx.beginPath();
      trace(ctx, [
        at(pm, carLat - 2, h),
        at(pm, carLat + 2, h),
        at(pm, carLat + 1.6, h + 1.4),
        at(pm, carLat - 1.4, h + 1.4),
      ]);
      ctx.fill();
    }
    // The joints of the wall's panels, where the lens sees them.
    ctx.strokeStyle = kerb;
    ctx.lineWidth = Math.max(1, far.s * 0.08);
    ctx.beginPath();
    for (let i = 1; i < UNDER_STEPS.length; i++) {
      const [x, y] = at(far, lats[i], hs[i]);
      ctx.moveTo(x, y);
      ctx.lineTo(x, at(far, lats[i], 0)[1]);
    }
    ctx.stroke();
    ctx.restore();
    // The wall's coping and the near edge of the cutting, inked.
    ctx.strokeStyle = INK;
    ctx.globalAlpha = sc.haze(z) * 0.6;
    ctx.lineWidth = inkWidth(far.s) * 0.7;
    ctx.beginPath();
    trace(
      ctx,
      lats.slice(0, -2).map((l) => at(far, l, 0)),
      false,
    );
    trace(
      ctx,
      lats.slice(0, -2).map((l) => at(near, l, 0)),
      false,
    );
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

const smoothStep = (t: number): number => t * t * (3 - 2 * t);

/** A house of a village street, its front, end wall, roof, windows and door. */
function housePiece(sc: BuiltScene, h: House): Piece | null {
  const { camD, endD, cam } = sc;
  const far = h.d + h.length;
  if (far < camD + 1.5 || h.d > endD || h.d - camD > HOUSES_SEEN_M) return null;
  return {
    d: far,
    draw: () => {
      const ctx = sc.ctx;
      const near = Math.max(h.d, camD + 1);
      const a = placeOnRoad(cam, far);
      const b = placeOnRoad(cam, near);
      const o = h.side * h.out;
      const back = h.side * (h.out + h.depth);
      const z = b.z;
      const wall = sc.paint(h.colour, z);
      const roof = sc.paint(h.roofColour, z);
      sc.crest(far, a.y, () => {
        // The end wall seen down the street (hidden by the next house when they are joined).
        if (near === h.d) {
          ctx.fillStyle = sc.paint(mix(h.colour, '#3c4a5c', 0.2), z);
          ctx.beginPath();
          const end: [number, number][] = [
            at(b, o, 0),
            at(b, back, 0),
            at(b, back, h.wall),
            at(b, o, h.wall),
          ];
          if (h.roof === 'gable') end.push(at(b, (o + back) / 2, h.wall + h.rise));
          trace(ctx, end.length === 5 ? [end[0], end[1], end[2], end[4], end[3]] : end);
          ctx.fill();
        }
        const front: [number, number][] = [
          at(a, o, 0),
          at(b, o, 0),
          at(b, o, h.wall),
          at(a, o, h.wall),
        ];
        if (h.roof === 'step' && near === h.d) {
          // A stepped gable facing the street, the Low Countries' way, and the roof behind it
          // running back from the street.
          const top = stepGable(sc, h, near, far, o);
          const behind = stepGable(sc, h, near, far, h.side * (h.out + h.depth));
          ctx.fillStyle = roof;
          ctx.beginPath();
          trace(ctx, [...top, ...behind.reverse()]);
          ctx.fill();
          front.splice(2, 2, ...top);
        }
        ctx.fillStyle = wall;
        ctx.beginPath();
        trace(ctx, front);
        ctx.fill();
        let ridge: [number, number][] | null = null;
        if (h.roof === 'gable') {
          // The roof slope over the front, up to the ridge along the street.
          const mid = h.side * (h.out + h.depth / 2);
          ridge = [
            at(a, o, h.wall),
            at(b, o, h.wall),
            at(b, mid, h.wall + h.rise),
            at(a, mid, h.wall + h.rise),
          ];
          ctx.fillStyle = roof;
          ctx.beginPath();
          trace(ctx, ridge);
          ctx.fill();
        } else if (h.roof === 'flat') {
          ctx.fillStyle = roof;
          ctx.beginPath();
          trace(ctx, [
            at(a, o, h.wall),
            at(b, o, h.wall),
            at(b, o, h.wall + 0.6),
            at(a, o, h.wall + 0.6),
          ]);
          ctx.fill();
        }
        if (sc.extras) drawWindows(sc, h, near, far, o);
        ctx.strokeStyle = INK;
        ctx.lineWidth = inkWidth(b.s) * 0.8;
        ctx.globalAlpha = sc.haze(z);
        ctx.beginPath();
        trace(ctx, front);
        if (ridge) trace(ctx, ridge);
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
    },
  };
}

/** The outline of a stepped gable from the near end of a house to its far end, `lat` out. */
function stepGable(
  sc: BuiltScene,
  h: House,
  near: number,
  far: number,
  lat: number,
): [number, number][] {
  const steps = 3;
  // Each step is in from the edge by this share of the front, and a third of the rise up.
  const inset = (k: number) => (k / steps) * 0.4;
  const level = (k: number) => h.wall + (h.rise * (k + 1)) / steps;
  const pts: [number, number][] = [[0, h.wall]];
  for (let k = 0; k < steps; k++) {
    pts.push([inset(k), level(k)]);
    if (k < steps - 1) pts.push([inset(k + 1), level(k)]);
  }
  for (let k = steps - 1; k >= 0; k--) {
    if (k < steps - 1) pts.push([1 - inset(k + 1), level(k)]);
    pts.push([1 - inset(k), level(k)]);
  }
  pts.push([1, h.wall]);
  return pts.map(([t, z]) => at(placeOnRoad(sc.cam, near + (far - near) * t), lat, z));
}

/** The windows of a house front, floor by floor, and its door. */
function drawWindows(sc: BuiltScene, h: House, near: number, far: number, o: number): void {
  const { ctx, cam } = sc;
  const cols = Math.max(1, Math.round(h.length / 2.7));
  const full = h.length / cols;
  const pane = Math.min(1.1, full * 0.45);
  const nearP = placeOnRoad(cam, near);
  if (pane * nearP.s * Math.abs(Math.sin(Math.atan2(o, Math.max(1, nearP.z)))) < WINDOW_PX) return;
  // Lit windows at dusk and inside, dark glass by day.
  const glass = sc.paint(WINDOW, nearP.z);
  const door = sc.paint(DOOR, nearP.z);
  const lit = sc.paint(WINDOW_LIT, nearP.z);
  ctx.beginPath();
  const doorAt = h.door !== undefined ? Math.floor(h.door * cols) : -1;
  const lamps: [number, number][][] = [];
  let doorway: [number, number][] | null = null;
  for (let c = 0; c < cols; c++) {
    const d0 = far - (c + 0.5) * full - pane / 2;
    const d1 = d0 + pane;
    if (d0 < near || d1 > far) continue;
    const p = placeOnRoad(cam, d0);
    const q = placeOnRoad(cam, d1);
    for (let k = 0; k < h.floors; k++) {
      if (k === 0 && c === doorAt) {
        doorway = [at(p, o, 0), at(q, o, 0), at(q, o, 2.2), at(p, o, 2.2)];
        continue;
      }
      const base = k === 0 ? 0.9 : GROUND_FLOOR_M + (k - 1) * FLOOR_M + 0.8;
      const tall = k === 0 ? 1.7 : 1.35;
      const win: [number, number][] = [
        at(p, o, base),
        at(q, o, base),
        at(q, o, base + tall),
        at(p, o, base + tall),
      ];
      // A lamp left on in a window here and there.
      if (hash(h.d * 7 + c * 13 + k) < 0.08) lamps.push(win);
      else trace(ctx, win);
    }
  }
  ctx.fillStyle = glass;
  ctx.fill();
  if (lamps.length) {
    ctx.fillStyle = lit;
    ctx.beginPath();
    for (const win of lamps) trace(ctx, win);
    ctx.fill();
  }
  if (doorway) {
    ctx.fillStyle = door;
    ctx.beginPath();
    trace(ctx, doorway);
    ctx.fill();
  }
}

/** Strings of flags across a village street, near its middle. */
function buntingPieces(sc: BuiltScene, f: CourseFeature, out: Piece[]): void {
  const { camD, endD, cam } = sc;
  // The village's middle is its junction, at one end of the street.
  const middle = f.centre ?? f.to;
  for (let k = 0; k * BUNTING_EVERY_M < BUNTING_OVER_M; k++) {
    const d =
      middle === f.from ? f.from + 14 + k * BUNTING_EVERY_M : f.to - 14 - k * BUNTING_EVERY_M;
    if (d < f.from || d > f.to || d < camD + 3 || d > endD) continue;
    out.push({
      d,
      draw: () => {
        const ctx = sc.ctx;
        const p = placeOnRoad(cam, d);
        const span = ROAD_HALF_M + 3.4;
        const n = 14;
        const pts: [number, number][] = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const lat = -span + 2 * span * t;
          pts.push(at(p, lat, 6.4 - 1.1 * 4 * t * (1 - t)));
        }
        ctx.globalAlpha = sc.haze(p.z);
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(0.5, inkWidth(p.s) * 0.5);
        ctx.beginPath();
        trace(ctx, pts, false);
        ctx.stroke();
        for (let i = 0; i < n; i++) {
          const [x0, y0] = pts[i];
          const [x1, y1] = pts[i + 1];
          ctx.fillStyle = BUNTING[(i + k) % BUNTING.length];
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo((x0 + x1) / 2, (y0 + y1) / 2 + p.s * 0.55);
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    });
  }
}

/** Everything built that is in sight, farthest first. */
export function builtPieces(sc: BuiltScene): Piece[] {
  const out: Piece[] = [];
  const { course, camD, endD } = sc;
  for (const f of course.features ?? []) {
    if (f.from > endD) break;
    if (f.to < camD - 10) continue;
    switch (f.kind) {
      case 'tunnel':
        tunnelPieces(sc, f, out);
        break;
      case 'overpass':
        overpassPieces(sc, f, out);
        break;
      case 'viaduct':
        viaductPieces(sc, f, out);
        break;
      case 'gate':
        gatePieces(sc, f, out);
        break;
      case 'bridge':
      case 'flyover':
        bridgePieces(sc, f, out);
        break;
      case 'town':
        buntingPieces(sc, f, out);
        break;
    }
  }
  for (const h of course.houses ?? []) {
    if (h.d > endD) break;
    const piece = housePiece(sc, h);
    if (piece) out.push(piece);
  }
  return out.sort((a, b) => b.d - a.d);
}

const grounds = new WeakMap<Look, Map<string, Look>>();

/**
 * The ground's look at a place a structure changes it: a river under a bridge (water both
 * sides), a village street paved to the house fronts.
 */
export function groundLook(course: Course, d: number, look: Look): Look {
  const f = featureAt(course, d, ['bridge', 'town', 'tunnel']);
  if (!f) return look;
  let known = grounds.get(look);
  if (!known) grounds.set(look, (known = new Map()));
  let out = known.get(f.kind);
  if (!out) {
    const water = look.water?.color ?? '#7fb3cf';
    const fill =
      f.kind === 'bridge'
        ? [water, mix(water, '#ffffff', 0.08)]
        : f.kind === 'tunnel'
          ? ['#56514b']
          : ['#cbc3b4', '#c4bcae'];
    out = {
      ...look,
      key: `${look.key}~${f.kind}`,
      open: fill,
      slopes: fill,
      rock: fill,
      snow: fill,
      verge:
        f.kind === 'town'
          ? '#d8d0c0'
          : f.kind === 'tunnel'
            ? '#8d877e'
            : mix(look.road, '#9a958c', 0.25),
      hedge: null,
      rows: undefined,
      blooms: undefined,
      furrows: false,
      water: undefined,
    };
    known.set(f.kind, out);
  }
  return out;
}

/** True when nothing grows or is fenced by the road at `d`: a tunnel, a bridge, a street. */
export function builtOver(course: Course, d: number): boolean {
  return !!featureAt(course, d, ['tunnel', 'bridge', 'flyover', 'town']);
}

/** True when the camera at `camD` is inside a tunnel (well past its mouth). */
export function inTunnel(course: Course, camD: number): boolean {
  const f = featureAt(course, camD, ['tunnel']);
  return !!f && camD > f.from + 3 && camD < f.to - 3;
}
