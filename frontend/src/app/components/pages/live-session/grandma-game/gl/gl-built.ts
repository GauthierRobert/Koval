/**
 * What the road goes through, under and over (the course's `features`, laid out by the
 * world's road design), built for the WebGL renderer: a tunnel's hill raised in the land with
 * a level cutting for the road, its stone portals, its vault and dark floor; the arches of a
 * stone viaduct across the road, a concrete overpass, a town gate with its towers. Bridges
 * and flyovers are rivers (or a road below) found by `findPlaces` and built with the town
 * bridges; villages and avenues are the towns and the roadside drawings.
 *
 * The shapes come from `sketch-structures` (seeded: a tunnel or a gate is the same on every
 * ride). Pure: no WebGL.
 */
import { Course, CourseFeature, ROAD_HALF_M, lookAt } from '../sketch/sketch-course';
import {
  GATE_ARCH,
  HILL_HALF_M,
  PORTAL_RING,
  ShapePoint,
  TUNNEL_ARCH,
  TUNNEL_CROWN_M,
  TUNNEL_HALF_M,
  gate,
  heightOn,
  portalHill,
  viaduct,
} from '../sketch/sketch-structures';
import { Corner, MATERIAL, PAL, Paint, SolidBuilder, hash2 } from './gl-solids';

/** The hill rises over this before a tunnel's mouth, and falls over this after its exit. */
const RAMP_M = 80;
/** The land stays level this far either side of the road's middle through a tunnel's hill. */
const CUT_M = 5.6;
/** ...and stands at the hill's full height from here out, at the mouth. */
const CUT_FULL_M = 7;
/** The cutting opens out this much per metre in front of a mouth (it is a V, seen from above). */
const CUT_OPENS = 1.5;
/** A portal's face spans this far either side of the road's middle. */
const FACE_HALF_M = 8.5;
/** Metres between two rings of a tunnel's vault. */
const VAULT_STEP_M = 6;
/** Over a mouth the hill starts this high, a stone face's height over the portal's ring... */
const BROW_M = PORTAL_RING[Math.floor(PORTAL_RING.length / 2)][1] + 3.3;
/** ...and climbs back from it this much per metre into the hill, and this much per metre out
 * to either side beyond the face: a hillside over the portal, not a cliff. */
const SLOPE_BACK = 0.75;
const SLOPE_SIDE = 0.65;
/** Metres between two lines of the lid over the cutting, across the road. */
const LID_STEP_M = 1.4;

/** Ids of what is built here (the outlines between them; see the solid shader). */
export const BUILT_ID = {
  vault: 9050,
  floor: 9051,
  portal: 9052,
  ring: 9053,
  viaduct: 9054,
  deck: 9055,
  gate: 9056,
  tower: 9057,
  overpass: 9058,
  pier: 9059,
} as const;

/** Things across the road: a band `half` wide either side, from `from` to `to`. */
export interface Span {
  from: number;
  to: number;
  half: number;
}

const OVERPASS = { half: 140, depth: 9, under: 5.4, deck: 6.5, parapet: 7.4, abutment: 12 };

function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

const outlines = new Map<number, ShapePoint[]>();
/** A tunnel's hill, seen from in front of its mouth (made once per tunnel). */
function hillOf(seed: number): ShapePoint[] {
  let o = outlines.get(seed);
  if (!o) {
    if (outlines.size > 64) outlines.clear();
    o = portalHill(seed);
    outlines.set(seed, o);
  }
  return o;
}

/**
 * The height a tunnel's hill adds to the land at (d, lat), over the road's level: the hill's
 * outline all along the tunnel, eased away before the mouth and after the exit, with a level
 * cutting along the road that opens out in front of each mouth.
 */
export function tunnelHill(
  course: Pick<Course, 'features' | 'looks' | 'zones' | 'look'>,
  d: number,
  lat: number,
): number {
  const list = course.features;
  if (!list) return 0;
  const a = Math.abs(lat);
  if (a <= CUT_M || a >= HILL_HALF_M) return 0;
  let h = 0;
  for (const f of list) {
    if (f.from - RAMP_M > d) break;
    if (f.kind !== 'tunnel' || d > f.to + RAMP_M) continue;
    const out = Math.max(f.from - d, d - f.to, 0);
    const into = Math.max(0, Math.min(d - f.from, f.to - d));
    const along = smooth(1 - out / RAMP_M);
    const brow = BROW_M + into * SLOPE_BACK + Math.max(0, a - FACE_HALF_M) * SLOPE_SIDE;
    const cut = smooth((a - CUT_M) / (CUT_FULL_M - CUT_M + out * CUT_OPENS));
    // Never out over the water (a fjord's, a lake's): the hill comes down to its shore.
    const water = (course.looks.length ? lookAt(course as Course, d) : course.look).water;
    const shore = water && Math.sign(lat) === water.side ? smooth((water.from - 6 - a) / 30) : 1;
    h = Math.max(h, Math.min(heightOn(hillOf(f.seed), lat), brow) * along * cut * shore);
  }
  return h;
}

/**
 * The hillside over a tunnel's cutting, between its two sides (the land is level there, under
 * the vault): from the hill's height beside the cutting on the left to its height on the right,
 * never under the vault's crown.
 */
function lidAt(course: Course, d: number, lat: number): number {
  const side = CUT_FULL_M + 0.01;
  const left = tunnelHill(course, d, -side);
  const right = tunnelHill(course, d, side);
  const t = (Math.max(-side, Math.min(side, lat)) + side) / (2 * side);
  return Math.max(TUNNEL_CROWN_M + 0.8, left + (right - left) * t);
}

/** What spans the road and keeps hedges, fences and tufts away (see `builtOver`). */
export function builtSpans(course: Course): Span[] {
  const out: Span[] = [];
  for (const f of course.features ?? []) {
    if (f.kind === 'tunnel') out.push({ from: f.from - 6, to: f.to + 6, half: CUT_FULL_M + 2 });
    else if (f.kind === 'viaduct')
      out.push({ from: f.from - 5, to: f.from + 5, half: viaduct(f.seed).half });
    else if (f.kind === 'gate')
      out.push({ from: f.from - 6, to: f.from + 6, half: gate(f.seed).wallHalf });
    else if (f.kind === 'overpass')
      out.push({ from: f.from - 6, to: f.from + 6, half: OVERPASS.half });
  }
  return out;
}

/** Builds every tunnel, viaduct, overpass and gate of the course. */
export function buildFeatures(b: SolidBuilder): void {
  const course = b.course;
  for (const f of course.features ?? []) {
    if (f.to < course.origin - 20 || f.from > course.length) continue;
    if (f.kind === 'tunnel') tunnel(b, f);
    else if (f.kind === 'viaduct') viaductOver(b, f);
    else if (f.kind === 'overpass') overpass(b, f);
    else if (f.kind === 'gate') townGate(b, f);
  }
  b.anchor = null;
  b.landPart = 0;
}

// --- Tunnels ------------------------------------------------------------------------------------

/** A quad standing across the road at `d`: from lateral a to b, heights over the road's level. */
function across(
  b: SolidBuilder,
  d: number,
  pts: { lat: number; lo: number; hi: number }[],
  p: Paint,
  settles: boolean,
): void {
  for (let n = 0; n + 1 < pts.length; n++) {
    const [s, t] = [pts[n], pts[n + 1]];
    if (t.lat - s.lat < 1e-4 && Math.abs(t.lo - s.lo) < 1e-4) continue;
    const g = (up: number) => (settles ? up : 0);
    b.poly(
      [
        { d, lat: s.lat, up: s.lo, u: s.lat, v: s.lo, g: g(s.lo) },
        { d, lat: t.lat, up: t.lo, u: t.lat, v: t.lo, g: g(t.lo) },
        { d, lat: t.lat, up: t.hi, u: t.lat, v: t.hi, g: g(t.hi) },
        { d, lat: s.lat, up: s.hi, u: s.lat, v: s.hi, g: g(s.hi) },
      ],
      p,
    );
  }
}

function tunnel(b: SolidBuilder, f: CourseFeature): void {
  const course = b.course;
  const a = Math.max(f.from, course.origin);
  const z = Math.min(f.to, course.length);
  b.anchor = null;
  b.landPart = 0;
  // Inside: no sun, no shadow.
  const shadow = b.shadow;
  b.shadow = null;
  if (z > a) {
    const into = (d: number) => Math.max(0, Math.min(d - f.from, f.to - d));
    const steps = Math.max(1, Math.ceil((z - a) / VAULT_STEP_M));
    const vault: Paint = { colour: PAL.masonry, id: BUILT_ID.vault, material: MATERIAL.tunnel };
    const floor: Paint = { colour: PAL.road, id: BUILT_ID.floor, material: MATERIAL.tunnel };
    for (let k = 0; k < steps; k++) {
      const d0 = a + ((z - a) * k) / steps;
      const d1 = a + ((z - a) * (k + 1)) / steps;
      const at = (d: number, lat: number, up: number, v = up): Corner => ({
        d,
        lat,
        up,
        u: d - f.from,
        v,
        g: up,
        k: into(d),
      });
      for (let i = 0; i + 1 < TUNNEL_ARCH.length; i++) {
        const [l0, h0] = TUNNEL_ARCH[i];
        const [l1, h1] = TUNNEL_ARCH[i + 1];
        b.poly([at(d0, l0, h0), at(d1, l0, h0), at(d1, l1, h1), at(d0, l1, h1)], vault);
      }
      // The floor, a hair over the road the land drew (the ground mesh runs on underneath).
      const w = TUNNEL_HALF_M;
      b.poly(
        [at(d0, -w, 0.05, -1), at(d1, -w, 0.05, -1), at(d1, w, 0.05, -1), at(d0, w, 0.05, -1)],
        floor,
      );
    }
  }
  // The lid: the hillside closed over the cutting, from one mouth's brow to the other's.
  if (z > a) {
    const lid: Paint = { colour: PAL.slopes, id: BUILT_ID.portal + 10 };
    const steps = Math.max(1, Math.ceil((z - a) / VAULT_STEP_M));
    const across = Math.ceil((2 * CUT_FULL_M) / LID_STEP_M);
    const corner = (d: number, lat: number): Corner => {
      const up = lidAt(course, d, lat);
      return { d, lat, up, u: lat, v: d, g: up };
    };
    for (let k = 0; k < steps; k++) {
      const d0 = a + ((z - a) * k) / steps;
      const d1 = a + ((z - a) * (k + 1)) / steps;
      for (let i = 0; i < across; i++) {
        const l0 = -CUT_FULL_M - 0.05 + ((2 * CUT_FULL_M + 0.1) * i) / across;
        const l1 = -CUT_FULL_M - 0.05 + ((2 * CUT_FULL_M + 0.1) * (i + 1)) / across;
        b.poly([corner(d0, l0), corner(d0, l1), corner(d1, l1), corner(d1, l0)], lid);
      }
    }
  }
  b.shadow = shadow;
  if (f.from >= course.origin && f.from <= course.length) portal(b, f.from, -1);
  if (f.to >= course.origin && f.to <= course.length) portal(b, f.to, 1);
}

/** A tunnel's mouth at `d`, facing back down the road (`facing` -1) or on along it (1). */
function portal(b: SolidBuilder, d: number, facing: -1 | 1): void {
  b.anchor = d;
  const ringHalf = PORTAL_RING[0][0] * -1;
  // The face: the hillside cut back square over the stone ring, as high as the hill there.
  const lats: number[] = [];
  for (let l = -FACE_HALF_M; l <= FACE_HALF_M + 1e-6; l += 0.5) lats.push(l);
  for (const [l] of PORTAL_RING) lats.push(l);
  lats.push(-ringHalf - 1e-3, ringHalf + 1e-3);
  lats.sort((x, y) => x - y);
  const pts = lats.map((lat) => {
    const inRing = Math.abs(lat) <= ringHalf;
    const lo = inRing ? heightOn(PORTAL_RING, lat) : 0;
    // As high as the lid over the cutting, and as the hill beside it out at the face's ends.
    const hill =
      Math.abs(lat) > CUT_FULL_M ? tunnelHill(b.course, d, lat) : lidAt(b.course, d, lat);
    return { lat, lo, hi: Math.max(lo + 0.6, hill + 0.3) };
  });
  // The face is stone up to the hill's line: the lid and the hillside meet its top.
  across(b, d, pts, { colour: PAL.masonry, id: BUILT_ID.portal, material: MATERIAL.masonry }, true);
  // The stone ring round the mouth, standing a little proud of the face.
  const ringD = d + facing * 0.3;
  const ring: Paint = { colour: PAL.masonry, id: BUILT_ID.ring, material: MATERIAL.masonry };
  for (let i = 0; i + 1 < TUNNEL_ARCH.length; i++) {
    const [a0, h0] = TUNNEL_ARCH[i];
    const [a1, h1] = TUNNEL_ARCH[i + 1];
    const [r0, k0] = PORTAL_RING[i];
    const [r1, k1] = PORTAL_RING[i + 1];
    b.poly(
      [
        { d: ringD, lat: a0, up: h0, u: a0, v: h0, g: h0 },
        { d: ringD, lat: a1, up: h1, u: a1, v: h1, g: h1 },
        { d: ringD, lat: r1, up: k1, u: r1, v: k1, g: k1 },
        { d: ringD, lat: r0, up: k0, u: r0, v: k0, g: k0 },
      ],
      ring,
    );
  }
  ivy(b, d, facing, pts, ringHalf);
  b.anchor = null;
}

/** The hillside's id for what hangs off it (a hedge's: leafy, outlined against the stone). */
const IVY_ID = 9001;

/**
 * Ivy and the hill's grass hanging over a portal's brow, a ragged curtain of leaves over the
 * top of the stone (never down over the mouth), a few long strands beside the ring: an old
 * mouth the hillside is taking back, as the painted ones are.
 */
function ivy(
  b: SolidBuilder,
  d: number,
  facing: -1 | 1,
  face: { lat: number; lo: number; hi: number }[],
  ringHalf: number,
): void {
  const seed = Math.round(d * 7);
  const at = d + facing * 0.12;
  const topAt = (lat: number) => {
    // (the face's own top, between its points)
    for (let n = 0; n + 1 < face.length; n++) {
      const [s, t] = [face[n], face[n + 1]];
      if (lat >= s.lat && lat <= t.lat) {
        const k = t.lat - s.lat > 1e-6 ? (lat - s.lat) / (t.lat - s.lat) : 0;
        return s.hi + (t.hi - s.hi) * k;
      }
    }
    return face[face.length - 1].hi;
  };
  // Tongues of leaves hanging from the swags, round at their tips, every metre or so.
  const tongues: { at: number; half: number; len: number }[] = [];
  for (let k = -Math.ceil(FACE_HALF_M); k <= Math.ceil(FACE_HALF_M); k++) {
    if (hash2(seed + k, 62) < 0.45) continue;
    tongues.push({
      at: k + 0.8 * (hash2(seed + k, 65) - 0.5),
      half: 0.22 + 0.3 * hash2(seed + k, 66),
      len: 0.6 + 2.8 * hash2(seed + k, 67) ** 1.5,
    });
  }
  const curtain: { d: number; lat: number; lo: number; hi: number }[] = [];
  const step = 0.15;
  const n0 = Math.ceil(FACE_HALF_M / step);
  for (let i = -n0; i <= n0; i++) {
    const lat = Math.max(-FACE_HALF_M, Math.min(FACE_HALF_M, i * step));
    const top = topAt(lat);
    // (the ring's top, or the ground beside it: the leaves stop clear of the mouth)
    const floor = Math.abs(lat) <= ringHalf + 0.3 ? heightOn(PORTAL_RING, lat) + 0.35 : 0.9;
    // Swags of leaves, a bare stretch now and then where the stone shows.
    const swag = 0.75 + 0.35 * Math.sin(lat * 1.1 + seed) + 0.2 * Math.sin(lat * 2.7 + seed * 0.7);
    let tongue = 0;
    for (const t of tongues) {
      const x = (lat - t.at) / t.half;
      if (Math.abs(x) < 1) tongue = Math.max(tongue, t.len * Math.sqrt(1 - x * x));
    }
    const bare =
      0.35 + 0.65 * Math.min(1, Math.max(0, 1.5 * Math.sin(lat * 0.55 + seed * 1.3) + 1));
    const drop = Math.min(top - floor, Math.max(0.3, (swag + tongue) * bare));
    curtain.push({ d: at, lat, lo: top - drop, hi: top + 0.3 });
  }
  // (v kept under a hedge's bush tops, which the shader rounds off: the curtain's top is in the
  // hill, its ragged foot is the leaves')
  const leaves: Paint = { colour: PAL.hedge, id: IVY_ID };
  for (let n = 0; n + 1 < curtain.length; n++) {
    const [s, t] = [curtain[n], curtain[n + 1]];
    b.poly(
      [
        { d: s.d, lat: s.lat, up: s.lo, u: s.lat, v: 0 },
        { d: t.d, lat: t.lat, up: t.lo, u: t.lat, v: 0 },
        { d: t.d, lat: t.lat, up: t.hi, u: t.lat, v: 0.6 },
        { d: s.d, lat: s.lat, up: s.hi, u: s.lat, v: 0.6 },
      ],
      leaves,
    );
  }
}

// --- Viaducts, overpasses, gates ---------------------------------------------------------------

/** An upright box, in the road's frame (anchored by the caller). */
function box(
  b: SolidBuilder,
  d0: number,
  d1: number,
  l0: number,
  l1: number,
  lo: number,
  hi: number,
  p: Paint,
): void {
  const c: [number, number][] = [
    [d0, l0],
    [d1, l0],
    [d1, l1],
    [d0, l1],
  ];
  for (let k = 0; k < 4; k++) {
    const [da, la] = c[k];
    const [db, lb] = c[(k + 1) % 4];
    const w = Math.hypot(db - da, lb - la);
    b.poly(
      [
        { d: da, lat: la, up: lo, u: 0, v: 0 },
        { d: db, lat: lb, up: lo, u: w, v: 0 },
        { d: db, lat: lb, up: hi, u: w, v: hi - lo },
        { d: da, lat: la, up: hi, u: 0, v: hi - lo },
      ],
      p,
    );
  }
  b.poly(
    c.map(([d, lat]) => ({ d, lat, up: hi })),
    p,
  );
}

/** The vault of an opening (`outline`, from foot to foot) through a wall from d0 to d1. */
function soffit(
  b: SolidBuilder,
  d0: number,
  d1: number,
  outline: readonly ShapePoint[],
  shift: number,
  p: Paint,
): void {
  for (let i = 0; i + 1 < outline.length; i++) {
    const [l0, h0] = outline[i];
    const [l1, h1] = outline[i + 1];
    b.poly(
      [
        { d: d0, lat: shift + l0, up: h0, u: d0, v: h0 },
        { d: d1, lat: shift + l0, up: h0, u: d1, v: h0 },
        { d: d1, lat: shift + l1, up: h1, u: d1, v: h1 },
        { d: d0, lat: shift + l1, up: h1, u: d0, v: h1 },
      ],
      p,
    );
  }
}

/** A round arch's outline over an opening `half` wide, springing at `spring`. */
function round(half: number, spring: number, foot: number, steps = 8): ShapePoint[] {
  const out: ShapePoint[] = [[-half, foot]];
  for (let k = 0; k <= steps; k++) {
    const a = Math.PI - (k * Math.PI) / steps;
    out.push([half * Math.cos(a), spring + half * Math.sin(a)]);
  }
  out.push([half, foot]);
  return out;
}

/** A stone viaduct crossing over the road on its arches, one of them over the road. */
function viaductOver(b: SolidBuilder, f: CourseFeature): void {
  const v = viaduct(f.seed);
  const mid = f.from;
  const d0 = mid - v.depth / 2;
  const d1 = mid + v.depth / 2;
  b.anchor = mid;
  b.landPart = 0;
  // (no cast shadow: it is laid at the road's level, and where the viaduct crosses a valley
  // below the road it hung in the air in front of the piers, a dark band across them)
  const shadow = b.shadow;
  b.shadow = null;
  const top = v.height + 1;
  const stone: Paint = { colour: PAL.masonry, id: BUILT_ID.viaduct, material: MATERIAL.masonry };
  const ground = (lat: number) => b.ground(mid, lat) - 1;
  const arches = [...v.arches].sort((x, y) => x.at - y.at);
  // The faces: the wall from end to end, its openings cut round over the piers.
  const pts: { lat: number; lo: number; hi: number }[] = [
    { lat: -v.half, lo: ground(-v.half), hi: top },
  ];
  for (const { at, half } of arches) {
    pts.push({ lat: at - half - 1e-3, lo: ground(at - half), hi: top });
    for (let k = 0; k <= 10; k++) {
      const x = -half + (2 * half * k) / 10;
      pts.push({
        lat: at + x,
        lo: v.spring + half * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)),
        hi: top,
      });
    }
    pts.push({ lat: at + half + 1e-3, lo: ground(at + half), hi: top });
  }
  pts.push({ lat: v.half, lo: ground(v.half), hi: top });
  for (const d of [d0, d1]) across(b, d, pts, stone, false);
  // Under each arch: its vault and the piers' sides, down to the land.
  for (const { at, half } of arches) {
    const foot = Math.min(ground(at - half), ground(at + half));
    if (foot > v.spring + half) continue;
    soffit(b, d0, d1, round(half, v.spring, foot), at, stone);
  }
  // The parapet's coping along the top.
  b.top(d0 - 0.2, d1 + 0.2, -v.half, v.half, top, PAL.trim, BUILT_ID.deck);
  b.shadow = shadow;
}

/** A concrete bridge carrying another road over this one, on embankments either side. */
function overpass(b: SolidBuilder, f: CourseFeature): void {
  const o = OVERPASS;
  const mid = f.from;
  const d0 = mid - o.depth / 2;
  const d1 = mid + o.depth / 2;
  b.anchor = mid;
  b.landPart = 0;
  const concrete: Paint = { colour: PAL.stone, id: BUILT_ID.overpass };
  const ground = (lat: number) => b.ground(mid, lat) - 0.5;
  const lats = [-o.half, -96, -64, -42, -28, -20, -16, -o.abutment];
  const pts: { lat: number; lo: number; hi: number }[] = [];
  for (const l of lats) pts.push({ lat: l, lo: ground(l), hi: o.parapet });
  pts.push({ lat: -o.abutment + 1e-3, lo: o.under, hi: o.parapet });
  pts.push({ lat: o.abutment - 1e-3, lo: o.under, hi: o.parapet });
  for (const l of [...lats].reverse()) pts.push({ lat: -l, lo: ground(-l), hi: o.parapet });
  for (const d of [d0, d1]) across(b, d, pts, concrete, false);
  // Its underside, the abutments' faces, the piers by the road.
  b.poly(
    [
      { d: d0, lat: -o.abutment, up: o.under },
      { d: d1, lat: -o.abutment, up: o.under },
      { d: d1, lat: o.abutment, up: o.under },
      { d: d0, lat: o.abutment, up: o.under },
    ],
    { colour: PAL.stone, id: BUILT_ID.deck },
  );
  for (const s of [-1, 1]) {
    const l = s * o.abutment;
    const lo = ground(l);
    b.poly(
      [
        { d: d0, lat: l, up: lo },
        { d: d1, lat: l, up: lo },
        { d: d1, lat: l, up: o.under },
        { d: d0, lat: l, up: o.under },
      ],
      concrete,
    );
    const p = s * (ROAD_HALF_M + 2.8);
    box(b, mid - 3, mid + 3, p - 0.5, p + 0.5, ground(p), o.under, {
      colour: PAL.stone,
      id: BUILT_ID.pier,
    });
  }
  // The parapets' rail, a darker band at the top of each face.
  for (const d of [d0 - 0.05, d1 + 0.05])
    across(
      b,
      d,
      [
        { lat: -o.half, lo: o.deck + 0.2, hi: o.parapet },
        { lat: o.half, lo: o.deck + 0.2, hi: o.parapet },
      ],
      { colour: PAL.steel, id: BUILT_ID.deck },
      false,
    );
}

/** A town gate: the gatehouse over the road between two towers, a wall either side. */
function townGate(b: SolidBuilder, f: CourseFeature): void {
  const g = gate(f.seed);
  const mid = f.from;
  const d0 = mid - g.depth / 2;
  const d1 = mid + g.depth / 2;
  b.anchor = mid;
  b.landPart = 0;
  const stone: Paint = { colour: PAL.masonry, id: BUILT_ID.gate, material: MATERIAL.masonry };
  const ground = (lat: number) => b.ground(mid, lat) - 1;
  const archHalf = GATE_ARCH[GATE_ARCH.length - 1][0];
  const house = g.wall + 2.5;
  const inner = g.towerAt - g.towerHalf;
  const pts: { lat: number; lo: number; hi: number }[] = [];
  for (let l = -g.wallHalf; l < -inner; l += 6) pts.push({ lat: l, lo: ground(l), hi: g.wall });
  pts.push({ lat: -inner, lo: ground(-inner), hi: g.wall });
  pts.push({ lat: -inner + 1e-3, lo: ground(-inner), hi: house });
  pts.push({ lat: -archHalf - 1e-3, lo: ground(-archHalf), hi: house });
  for (const [l, h] of GATE_ARCH)
    if (Math.abs(l) <= archHalf) pts.push({ lat: l, lo: h, hi: house });
  pts.push({ lat: archHalf + 1e-3, lo: ground(archHalf), hi: house });
  pts.push({ lat: inner - 1e-3, lo: ground(inner), hi: house });
  pts.push({ lat: inner, lo: ground(inner), hi: g.wall });
  for (let l = inner + 6; l <= g.wallHalf; l += 6) pts.push({ lat: l, lo: ground(l), hi: g.wall });
  pts.push({ lat: g.wallHalf, lo: ground(g.wallHalf), hi: g.wall });
  // (the arch's outline runs foot, wall, crown...: its two feet at the same lateral are kept
  // in order by the sort being stable)
  pts.sort((x, y) => x.lat - y.lat);
  for (const d of [d0, d1]) across(b, d, pts, stone, false);
  soffit(b, d0, d1, GATE_ARCH, 0, stone);
  b.top(d0, d1, -g.wallHalf, g.wallHalf, g.wall, PAL.trim, BUILT_ID.deck);
  b.top(d0, d1, -inner, inner, house, PAL.trim, BUILT_ID.deck);
  const tower: Paint = { colour: PAL.masonry, id: BUILT_ID.tower, material: MATERIAL.masonry };
  const merlon: Paint = { colour: PAL.masonry, id: BUILT_ID.tower };
  for (const s of [-1, 1]) {
    const c = s * g.towerAt;
    const [l0, l1] = [c - g.towerHalf, c + g.towerHalf];
    box(b, d0 - 1, d1 + 1, l0, l1, ground(c), g.tower, tower);
    // Merlons round the tower's top, and along the walls.
    for (const [ma, mb] of [
      [l0, l0 + g.merlon],
      [l1 - g.merlon, l1],
    ])
      for (const dd of [d0 - 1, d1 + 1 - g.merlon])
        box(b, dd, dd + g.merlon, ma, mb, g.tower, g.tower + 0.9, merlon);
    for (let l = g.towerAt + g.towerHalf + 0.6; l + g.merlon < g.wallHalf; l += g.merlon * 2)
      for (const dd of [d0, d1 - 0.5]) {
        const lat = s * l;
        box(
          b,
          dd,
          dd + 0.5,
          Math.min(lat, lat + s * g.merlon),
          Math.max(lat, lat + s * g.merlon),
          g.wall,
          g.wall + 0.9,
          merlon,
        );
      }
  }
}
