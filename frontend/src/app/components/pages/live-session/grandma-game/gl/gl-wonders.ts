/**
 * Wonders along the course, for a fantasy countryside: sacred groves (in the east a gate at
 * the road, a path of stone lanterns, a small wayside shrine and, behind it, a giant ancient
 * tree girded with a straw rope; elsewhere a whitewashed wayside chapel, a bench, and the
 * old tree hung with ribbons) and, now and then, a lone ancient tree in the fields.
 *
 * The drawings are original, drawn here as flat SVG like the hand-drawn files (foot at 0,0,
 * 100 units = `data-height-m` metres, y up negative) and baked on the scenery sheet with them.
 */
import { Course, Terrain, lookAt, onSideRoad, terrainAt } from '../sketch/sketch-course';
import type { Placed } from '../sketch/sketch-course';
import { wet } from './gl-landscape';
import { Places, SMOKE, builtOver, townStyle } from './gl-places';
import { hash2 } from './gl-solids';

export const ANCIENT = 'w-ancient';
export const LANTERN = 'w-lantern';
export const SHRINE = 'w-shrine';
/** The old tree of the west: ribbons tied to its low limb, no rope. */
export const ANCIENT_WEST = 'w-ancient-west';
export const CHAPEL = 'w-chapel';

/** A giant ancient tree, of either kind (the same crown, sway and shade). */
export const isAncient = (kind: string): boolean => kind === ANCIENT || kind === ANCIENT_WEST;

const svg = (box: string, heightM: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" data-height-m="${heightM}" fill="none" stroke="#2a2622" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const circles = (list: [number, number, number][]) =>
  list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');

/** A giant ancient tree: buttress roots, a straw rope round its trunk, a vast dome of a crown. */
function ancient(west = false): string {
  const crown: [number, number, number][] = [];
  // The dome: rings of clumps, wider low, a few high.
  const rings: [number, number, number, number][] = [
    [-50, 62, 9, 15],
    [-62, 50, 8, 16],
    [-74, 38, 7, 16],
    [-86, 22, 5, 14],
    [-94, 6, 2, 11],
  ];
  for (const [y, half, n, r] of rings)
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -half + (2 * half * i) / (n - 1);
      crown.push([x, y + 3 * Math.sin(i * 2.3), r + 3 * Math.cos(i * 1.7)]);
    }
  const light = crown
    .filter(([, y]) => y < -60)
    .map(([x, y, r]): [number, number, number] => [x - r * 0.25, y - r * 0.3, r * 0.6]);
  const streamers = [-7, 0, 7]
    .map(
      (x) =>
        `<polygon points="${x - 1.5},-21 ${x + 1.5},-21 ${x + 2.5},-17 ${x - 0.5},-17 ${x + 0.5},-13 ${x - 2.5},-13 ${x - 1.5},-9 ${x - 3.5},-9" fill="#f7f3e8" stroke-width="0.8"/>`,
    )
    .join('');
  return svg(
    '-96 -114 192 120',
    30,
    `<ellipse data-role="shadow" cx="10" cy="1" rx="60" ry="6" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      // Great limbs into the crown.
      `<polyline points="-8,-40 -26,-52 -44,-56" stroke="#6b4c36" stroke-width="4"/>` +
      `<polyline points="9,-42 30,-54 48,-58" stroke="#6b4c36" stroke-width="4"/>` +
      `<polyline points="0,-46 2,-62" stroke="#6b4c36" stroke-width="4"/>` +
      // The trunk, flaring into buttress roots.
      `<polygon points="-24,2 -15,-3 -11,-12 -10,-34 -15,-46 -6,-42 0,-50 7,-42 16,-48 11,-34 11,-12 15,-3 25,2" fill="#7a5a42" stroke-width="2"/>` +
      `<path d="M-21 1 L-13 -4 L-9 -14 L-8 -34 L-4 -40 L-4 -14 L-10 -3 Z" fill="#9a785a" stroke="none"/>` +
      `<polyline points="-2,-4 -1,-20 -3,-36" stroke="#4e3828" stroke-width="0.9"/>` +
      `<polyline points="7,-6 6,-22 8,-34" stroke="#4e3828" stroke-width="0.9"/>` +
      (west
        ? // Ribbons tied along the low limb, each its colour, lifting a little in the wind.
          [
            [-30, '#d9473b'],
            [-24, '#f1c64a'],
            [-18, '#3d74b8'],
            [-13, '#f5f1e6'],
            [24, '#d96a9a'],
            [31, '#f1c64a'],
            [38, '#5aa36a'],
          ]
            .map(([x, c]) => {
              const n = x as number;
              const y0 = n < 0 ? -52 - (n + 30) * 0.2 : -54 - (n - 24) * 0.25;
              return `<polyline points="${n},${y0} ${n + 1.5},${y0 + 7} ${n - 0.5},${y0 + 13} ${n + 1},${y0 + 18}" stroke="${c}" stroke-width="1.6"/>`;
            })
            .join('')
        : // The straw rope round the trunk, twisted, with paper streamers.
          `<polygon points="-11,-27 11.5,-27 12,-21 -11.5,-21" fill="#e6d49c" stroke-width="1.2"/>` +
          [-9, -5, -1, 3, 7]
            .map(
              (x) =>
                `<line x1="${x}" y1="-26.5" x2="${x + 3}" y2="-21.5" stroke="#b39556" stroke-width="0.8"/>`,
            )
            .join('') +
          streamers) +
      `<g data-role="blob" fill="#467a3e">${circles(crown)}</g>` +
      `<g fill="#6a9c4e" stroke="none">${circles(light)}</g>`,
  );
}

/** A stone lantern: a stepped base, a post, a firebox with a warm window, a roof, a finial. */
function lantern(): string {
  return svg(
    '-16 -104 32 106',
    2.2,
    `<ellipse data-role="shadow" cx="4" cy="1" rx="13" ry="2" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-11" y="-8" width="22" height="8" fill="#9b988f"/>` +
      `<rect x="-6" y="-15" width="12" height="7" fill="#a9a69c"/>` +
      `<rect x="-3.6" y="-50" width="7.2" height="35" fill="#a9a69c"/>` +
      `<rect x="-10" y="-56" width="20" height="6" fill="#9b988f"/>` +
      `<rect x="-7.5" y="-75" width="15" height="19" fill="#a9a69c"/>` +
      `<rect x="-3.8" y="-71" width="7.6" height="11" fill="#f2cf78" stroke-width="1"/>` +
      `<polygon points="-15,-74 15,-74 10,-85 -10,-85" fill="#8c897f"/>` +
      `<polygon points="-15,-74 -17,-78 -12,-76" fill="#8c897f"/>` +
      `<polygon points="15,-74 17,-78 12,-76" fill="#8c897f"/>` +
      `<circle cx="0" cy="-90" r="4.5" fill="#9b988f"/>` +
      `<polygon points="-1.5,-94 1.5,-94 0,-100" fill="#9b988f"/>` +
      `<ellipse cx="-3" cy="-84" rx="6" ry="1.8" fill="#6f9a4c" stroke="none"/>`,
  );
}

/** A small wayside shrine: a stone plinth, a wooden house with a deep roof, a rope and bell. */
function shrine(): string {
  return svg(
    '-36 -106 72 110',
    2.8,
    `<ellipse data-role="shadow" cx="8" cy="1" rx="30" ry="3" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-28" y="-14" width="56" height="14" fill="#a19e94"/>` +
      `<rect x="-22" y="-62" width="44" height="48" fill="#a2794f"/>` +
      `<rect x="-14" y="-54" width="28" height="34" fill="#5e4434"/>` +
      `<line x1="0" y1="-54" x2="0" y2="-20" stroke="#3e2c22" stroke-width="1"/>` +
      `<polygon points="-34,-60 34,-60 26,-80 -26,-80" fill="#5a606b" stroke-width="1.8"/>` +
      `<polygon points="-26,-80 26,-80 18,-90 -18,-90" fill="#6a717d" stroke-width="1.6"/>` +
      `<line x1="-22" y1="-92" x2="22" y2="-92" stroke="#5a606b" stroke-width="2.2"/>` +
      `<polyline points="-12,-60 -6,-57 0,-58 6,-57 12,-60" stroke="#e6d49c" stroke-width="2"/>` +
      `<line x1="0" y1="-58" x2="0" y2="-44" stroke="#c43e2e" stroke-width="1.2"/>` +
      `<circle cx="0" cy="-42" r="3" fill="#d9a43a"/>` +
      `<polygon points="-4,-50 -2,-50 -1,-46 -3,-46" fill="#f7f3e8" stroke-width="0.6"/>` +
      `<polygon points="3,-50 5,-50 6,-46 4,-46" fill="#f7f3e8" stroke-width="0.6"/>`,
  );
}

/**
 * A wayside chapel: whitewashed walls on a stone foot, a steep slate roof, a round-arched door
 * with flowers left at it, a little bell-cote on the gable.
 */
function chapel(): string {
  return svg(
    '-40 -150 80 154',
    5.2,
    `<ellipse data-role="shadow" cx="10" cy="1" rx="34" ry="3.5" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-26" y="-12" width="52" height="12" fill="#a19e94"/>` +
      `<rect x="-24" y="-74" width="48" height="62" fill="#f1ece0"/>` +
      `<path d="M-24 -74 L-24 -12 L-17 -12 L-18 -74 Z" fill="#d9d2c2" stroke="none"/>` +
      `<path d="M-10 -12 L-10 -40 A10 10 0 0 1 10 -40 L10 -12 Z" fill="#6b4a34"/>` +
      `<line x1="0" y1="-50" x2="0" y2="-12" stroke="#3e2c22" stroke-width="1"/>` +
      `<circle cx="0" cy="-60" r="4.5" fill="#7fa6c9" stroke-width="1.2"/>` +
      `<polygon points="-34,-72 0,-122 34,-72" fill="#56606c" stroke-width="1.8"/>` +
      `<polygon points="-34,-72 0,-122 -4,-122 -38,-72" fill="#6e7884" stroke="none"/>` +
      `<rect x="-6" y="-140" width="12" height="20" fill="#f1ece0"/>` +
      `<path d="M-3 -122 L-3 -132 A3 3 0 0 1 3 -132 L3 -122 Z" fill="#3e3a36"/>` +
      `<circle cx="0" cy="-125" r="1.8" fill="#d9a43a" stroke-width="0.6"/>` +
      `<polygon points="-9,-139 0,-148 9,-139" fill="#56606c" stroke-width="1.4"/>` +
      circles([
        [-15, -4, 3.2],
        [-11, -3, 2.6],
        [13, -4, 3],
      ]).replace(/<circle /g, '<circle fill="#5f9a52" ') +
      `<g stroke="none">${[
        [-15, -7, '#e0607a'],
        [-12, -5, '#f6efe0'],
        [12, -7, '#f1c64a'],
        [14, -5, '#e0607a'],
      ]
        .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="${c}"/>`)
        .join('')}</g>`,
  );
}

/**
 * Smoke from a chimney: soft round puffs rising and drifting off with the wind, shrinking
 * and paling as they go, as the films paint it (no outline but a faint one low down).
 */
function smoke(): string {
  // (a plume: puffs overlapping into one soft column, widening and drifting as it rises)
  const puffs: [number, number, number][] = [];
  for (let i = 0; i < 12; i++) {
    const k = i / 11;
    const x = 2 + 46 * k * k + 3 * Math.sin(i * 1.7);
    const y = -4 - 78 * k;
    puffs.push([x, y, 4.5 + 7 * k + 1.5 * Math.cos(i * 2.3)]);
  }
  const grey = (k: number) => (k < 0.3 ? '#cfd2d4' : k < 0.65 ? '#dde0e1' : '#e8e9e8');
  const body = puffs
    .map(
      ([x, y, r], i) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${grey(i / 11)}" stroke="none"/>`,
    )
    .join('');
  const light = puffs
    .filter((_, i) => i % 2 === 1)
    .map(
      ([x, y, r]) =>
        `<circle cx="${(x - r * 0.3).toFixed(1)}" cy="${(y - r * 0.35).toFixed(1)}" r="${(r * 0.55).toFixed(1)}" fill="#f6f5f1" stroke="none"/>`,
    )
    .join('');
  return svg('-10 -98 76 104', 7, body + light);
}

export function wonderArt(): { key: string; svg: string }[] {
  return [
    { key: ANCIENT, svg: ancient() },
    { key: LANTERN, svg: lantern() },
    { key: SHRINE, svg: shrine() },
    { key: ANCIENT_WEST, svg: ancient(true) },
    { key: CHAPEL, svg: chapel() },
    { key: SMOKE, svg: smoke() },
  ];
}

/** Can a grove (or a tree) stand on this side, `from` to `to` metres off the road, near `d`? */
function clear(course: Course, places: Places, d: number, side: number, from: number, to: number) {
  const look = lookAt(course, d);
  if (look.airless) return false;
  if (terrainAt(course, d) >= Terrain.Rock) return false;
  for (let lat = from; lat <= to; lat += 4) {
    const l = side * lat;
    if (wet(look, l) || builtOver(places, d, l, 8)) return false;
    for (const dd of [-12, 0, 12]) if (onSideRoad(course, d + dd, l, 4)) return false;
  }
  return true;
}

/** The wonders of the stretch of `course` it covers. */
export function placeWonders(
  course: Course,
  places: Places,
  has: (k: string) => boolean,
): Placed[] {
  const out: Placed[] = [];
  const put = (p: Omit<Placed, 'kind'> & { kind: string }) => {
    if (has(p.kind) && p.d > course.origin - 30 && p.d < course.length)
      out.push({ ...p, kind: p.kind as Placed['kind'] });
  };
  // A sacred grove every few kilometres.
  const GROVE_M = 2600;
  for (
    let c = Math.floor(course.origin / GROVE_M) - 1;
    c * GROVE_M < course.length + GROVE_M;
    c++
  ) {
    if (hash2(c, 4401) > 0.75) continue;
    const d = (c + 0.25 + 0.5 * hash2(c, 4402)) * GROVE_M;
    const s = hash2(c, 4403) < 0.5 ? -1 : 1;
    if (!clear(course, places, d, s, 5, 30)) continue;
    const size = 0.9 + 0.2 * hash2(c, 4404);
    if (townStyle(lookAt(course, d)) === 'east') {
      // Along the road: the gate, a row of lanterns on the verge, the shrine, the great tree.
      put({ d: d - 36, kind: 'torii', size: 0.55, lateral: s * 7 });
      for (let k = 0; k < 7; k++)
        put({ d: d - 30 + k * 5, kind: LANTERN, size: 0.95, lateral: s * 5.6 });
      put({ d: d + 4, kind: SHRINE, size: 1.1, lateral: s * 10 });
      put({ d: d + 14, kind: ANCIENT, size, lateral: s * 22 });
    } else {
      // A wayside chapel by the road, a bench under the old tree behind it.
      put({ d: d + 2, kind: CHAPEL, size: 1, lateral: s * 11 });
      put({ d: d + 12, kind: 'bench', size: 1, lateral: s * 15 });
      put({ d: d + 14, kind: ANCIENT_WEST, size, lateral: s * 22 });
    }
  }
  // A lone ancient tree in the fields, now and then.
  const LONE_M = 1500;
  for (let c = Math.floor(course.origin / LONE_M) - 1; c * LONE_M < course.length + LONE_M; c++) {
    if (hash2(c, 4501) > 0.4) continue;
    const d = (c + 0.2 + 0.6 * hash2(c, 4502)) * LONE_M;
    const s = hash2(c, 4503) < 0.5 ? -1 : 1;
    const lat = 26 + 40 * hash2(c, 4504);
    if (!clear(course, places, d, s, lat - 12, lat + 12)) continue;
    const east = townStyle(lookAt(course, d)) === 'east';
    put({
      d,
      kind: east ? ANCIENT : ANCIENT_WEST,
      size: 0.8 + 0.35 * hash2(c, 4505),
      lateral: s * lat,
    });
  }
  return out;
}
