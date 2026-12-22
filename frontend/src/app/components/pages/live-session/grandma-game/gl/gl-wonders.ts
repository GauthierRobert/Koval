/**
 * Wonders along the course, for a fantasy countryside: sacred groves (in the east a gate at
 * the road, a path of stone lanterns, a small wayside shrine and, behind it, a giant ancient
 * tree girded with a straw rope; elsewhere the country's own wayside place (a chapel, a cross,
 * a dovecote, a domed shrine, a thatched shelter), a bench, and the old tree hung with ribbons) and, now and then, a lone ancient tree in the fields.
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
/** A wooden cross on a stone plinth, a little roof over it, flowers at its foot. */
export const WAYSIDE_CROSS = 'w-cross';
/** A round stone dovecote with a cone of tiles, the doves about it. */
export const DOVECOTE = 'w-dovecote';
/** A small whitewashed shrine under a dome, a turquoise door (the dry countries). */
export const DOME = 'w-dome';
/** A thatched shelter on posts, a bench and water jars under it (the hut countries). */
export const SHELTER = 'w-shelter';
/** What stands by the road at a grove, whichever the country. */
export const GROVE_KINDS = ['w-shrine', CHAPEL, WAYSIDE_CROSS, DOVECOTE, DOME, SHELTER];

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

function wayside(): string {
  return svg(
    '-30 -122 60 126',
    3.2,
    `<ellipse data-role="shadow" cx="8" cy="1" rx="24" ry="3" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-17" y="-9" width="34" height="9" fill="#9d998f"/>` +
      `<rect x="-11" y="-18" width="22" height="9" fill="#b3afa4"/>` +
      `<rect x="-17" y="-9" width="8" height="9" fill="#8a867d" stroke="none"/>` +
      `<rect x="-3.5" y="-104" width="7" height="86" fill="#7a573d"/>` +
      `<rect x="-3.5" y="-104" width="2.5" height="86" fill="#93704f" stroke="none"/>` +
      `<rect x="-21" y="-86" width="42" height="6.5" fill="#7a573d"/>` +
      `<rect x="-21" y="-86" width="42" height="2.2" fill="#93704f" stroke="none"/>` +
      `<polygon points="-16,-103 0,-117 16,-103 13,-100 0,-111 -13,-100" fill="#5d4636"/>` +
      `<circle cx="0" cy="-74" r="3.2" fill="#d9a43a" stroke-width="0.8"/>` +
      circles([
        [-9, -21, 4],
        [-4, -22, 3.4],
        [8, -21, 4.2],
      ]).replace(/<circle /g, '<circle fill="#5f9a52" ') +
      `<g stroke="none">${[
        [-10, -24, '#e0607a'],
        [-5, -25, '#f6efe0'],
        [7, -24, '#f1c64a'],
        [10, -23, '#9b6ad6'],
      ]
        .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${c}"/>`)
        .join('')}</g>`,
  );
}

function dovecote(): string {
  const holes = [-11, -3.5, 4, 11.5]
    .map(
      (x) =>
        `<path d="M${x - 2} -68 L${x - 2} -72 A2 2 0 0 1 ${x + 2} -72 L${x + 2} -68 Z" fill="#3e3a36" stroke-width="0.8"/>`,
    )
    .join('');
  const stones = [
    [-12, -20],
    [4, -34],
    [-6, -48],
    [9, -12],
    [-14, -40],
  ]
    .map(
      ([x, y]) =>
        `<rect x="${x}" y="${y}" width="7" height="3.5" rx="1" fill="#d3c7b2" stroke="none"/>`,
    )
    .join('');
  const doves = [
    [26, -112],
    [34, -102],
    [-28, -118],
  ]
    .map(
      ([x, y]) =>
        `<path d="M${x - 4} ${y} Q${x - 2} ${y - 3} ${x} ${y} Q${x + 2} ${y - 3} ${x + 4} ${y}" stroke="#f6f3ec" stroke-width="1.4"/>`,
    )
    .join('');
  return svg(
    '-38 -132 76 136',
    4.6,
    `<ellipse data-role="shadow" cx="10" cy="1" rx="30" ry="3.5" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-18" y="-80" width="36" height="80" fill="#e8dfcd"/>` +
      `<path d="M8 -80 L18 -80 L18 0 L8 0 Q12 -40 8 -80 Z" fill="#d2c6af" stroke="none"/>` +
      stones +
      `<rect x="-21" y="-60" width="42" height="3.5" fill="#bcae95"/>` +
      holes +
      `<path d="M-6 0 L-6 -16 A6 6 0 0 1 6 -16 L6 0 Z" fill="#6b4a34"/>` +
      `<polygon points="-24,-80 0,-124 24,-80" fill="#b4553c"/>` +
      `<polygon points="-24,-80 0,-124 -4,-124 -16,-80" fill="#c96a4c" stroke="none"/>` +
      `<path d="M-20 -86 L20 -86 M-15 -95 L15 -95 M-10 -104 L10 -104" stroke="#8f3f2c" stroke-width="0.9"/>` +
      `<circle cx="0" cy="-127" r="2.6" fill="#f2efe8" stroke-width="0.8"/>` +
      doves,
  );
}

function dome(): string {
  return svg(
    '-36 -100 72 104',
    3.8,
    `<ellipse data-role="shadow" cx="10" cy="1" rx="32" ry="3.5" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-26" y="-52" width="52" height="52" fill="#f4eee3"/>` +
      `<rect x="-26" y="-52" width="9" height="52" fill="#e0d6c4" stroke="none"/>` +
      `<rect x="-28" y="-56" width="56" height="5" fill="#ece4d4"/>` +
      `<path d="M-22 -56 A22 28 0 0 1 22 -56 Z" fill="#f4eee3"/>` +
      `<path d="M-22 -56 A22 28 0 0 1 -2 -83.8 Q-14 -72 -12 -56 Z" fill="#e0d6c4" stroke="none"/>` +
      `<line x1="0" y1="-84" x2="0" y2="-93" stroke-width="1.4"/>` +
      `<circle cx="0" cy="-95" r="2.8" fill="#d9a43a" stroke-width="0.8"/>` +
      `<path d="M-8 0 L-8 -24 A8 8 0 0 1 8 -24 L8 0 Z" fill="#2c8c95"/>` +
      `<path d="M-18 -36 L-18 -42 A3 3 0 0 1 -12 -42 L-12 -36 Z" fill="#2c8c95" stroke-width="1"/>` +
      `<path d="M12 -36 L12 -42 A3 3 0 0 1 18 -42 L18 -36 Z" fill="#2c8c95" stroke-width="1"/>` +
      `<rect x="-27" y="-5" width="54" height="5" fill="#d8c9ae"/>` +
      `<path d="M20 -2 L23 -12 L33 -12 L36 -2 Z" fill="#c0703f"/>` +
      circles([
        [28, -17, 6],
        [24, -21, 4],
        [32, -22, 4.4],
      ]).replace(/<circle /g, '<circle fill="#6f9a4a" ') +
      `<g stroke="none">${[
        [26, -22, '#d63f8c'],
        [31, -19, '#d63f8c'],
        [29, -25, '#f08a2a'],
      ]
        .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${c}"/>`)
        .join('')}</g>`,
  );
}

function shelter(): string {
  const fringe = Array.from({ length: 12 }, (_, i) => {
    const x = -46 + i * 8;
    return `${x},-56 ${x + 4},-50`;
  }).join(' ');
  return svg(
    '-50 -96 100 100',
    3.4,
    `<ellipse data-role="shadow" cx="10" cy="1" rx="44" ry="4" fill="#77716a" fill-opacity="0.25" stroke="none"/>` +
      `<rect x="-22" y="-54" width="3.5" height="50" fill="#8f6c4b"/>` +
      `<rect x="18.5" y="-54" width="3.5" height="50" fill="#8f6c4b"/>` +
      `<rect x="-32" y="-56" width="4.5" height="56" fill="#7a5a3c"/>` +
      `<rect x="27.5" y="-56" width="4.5" height="56" fill="#7a5a3c"/>` +
      `<rect x="-20" y="-16" width="34" height="4" fill="#8a6446"/>` +
      `<path d="M-17 -12 L-17 0 M10 -12 L10 0" stroke-width="2"/>` +
      `<path d="M16 0 Q12 -6 15 -12 L16 -15 L22 -15 L23 -12 Q26 -6 22 0 Z" fill="#b8643a"/>` +
      `<path d="M24 0 Q20 -5 23 -10 L24 -12 L28 -12 L29 -10 Q32 -5 28 0 Z" fill="#9c5230"/>` +
      `<polygon points="-48,-56 0,-94 48,-56" fill="#c9a45a"/>` +
      `<polygon points="-48,-56 0,-94 -6,-94 -40,-56" fill="#dcbb72" stroke="none"/>` +
      `<polyline points="${fringe}" fill="none" stroke="#9c7b3c" stroke-width="1.2"/>` +
      `<path d="M-30 -66 L-16 -80 M-12 -62 L2 -82 M8 -62 L20 -74 M24 -60 L34 -68" stroke="#a88442" stroke-width="1"/>`,
  );
}

/**
 * Smoke from a chimney: soft round puffs rising and drifting off with the wind, shrinking
 * and paling as they go, as the films paint it (no outline but a faint one low down).
 */
function smoke(): string {
  // (one soft column, not a string of beads: a lumpy outline widening and drifting with the
  // wind as it rises, its lit side paler, breaking at the top into puffs that drift away)
  const n = 16;
  const at = (k: number) => 3 + 40 * k * k + 2 * Math.sin(k * 6.0);
  const wide = (k: number) => 2.5 + 15 * k;
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= n; i++) {
    const k = (i / n) * 0.8;
    const y = -3 - 80 * k;
    const lump = 1 + 0.28 * Math.sin(i * 1.9) * Math.min(1, k * 3);
    left.push(`${(at(k) - wide(k) * lump).toFixed(1)} ${y.toFixed(1)}`);
    right.push(`${(at(k) + wide(k) * 0.8 * (2 - lump)).toFixed(1)} ${(y + 1.5).toFixed(1)}`);
  }
  const head = `${(at(0.82) + 2).toFixed(1)} ${(-3 - 80 * 0.86).toFixed(1)}`;
  const outline = (pts: string[]) => pts.map((p) => `L${p}`).join(' ');
  const body =
    `<path d="M${left[0]} ${outline(left.slice(1))} Q${head} ${right[n]} ` +
    `${outline(right.slice(0, n).reverse())} Z" fill="#d3d6d8" stroke="#b4b8bb" stroke-width="0.7"/>`;
  const puffs: [number, number, number][] = [
    [at(0.86) + 6, -76, 9],
    [at(0.94) + 12, -86, 7],
    [at(1.0) + 20, -94, 5],
  ];
  const drift = puffs
    .map(
      ([x, y, r]) =>
        `<circle cx="${x.toFixed(1)}" cy="${y}" r="${r}" fill="#dfe1e2" stroke="#c3c6c8" stroke-width="0.6"/>`,
    )
    .join('');
  const lit = [0.3, 0.5, 0.68]
    .map((k) => {
      const r = 2 + 7 * k;
      return `<ellipse cx="${(at(k) - wide(k) * 0.35).toFixed(1)}" cy="${(-3 - 80 * k).toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.75).toFixed(1)}" fill="#eceeee" stroke="none"/>`;
    })
    .join('');
  return svg('-12 -104 90 110', 7, body + drift + lit);
}

export function wonderArt(): { key: string; svg: string }[] {
  return [
    { key: ANCIENT, svg: ancient() },
    { key: LANTERN, svg: lantern() },
    { key: SHRINE, svg: shrine() },
    { key: ANCIENT_WEST, svg: ancient(true) },
    { key: CHAPEL, svg: chapel() },
    { key: WAYSIDE_CROSS, svg: wayside() },
    { key: DOVECOTE, svg: dovecote() },
    { key: DOME, svg: dome() },
    { key: SHELTER, svg: shelter() },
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

/** A frosted or cloud-white country, by its verge: no great green tree there. */
function frosty(course: Course, d: number): boolean {
  const v = parseInt(lookAt(course, d).verge.slice(1), 16);
  return 0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255) > 0.8 * 255;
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
    const style = townStyle(lookAt(course, d));
    if (style === 'east') {
      // Along the road: the gate, a row of lanterns on the verge, the shrine, the great tree.
      put({ d: d - 36, kind: 'torii', size: 0.55, lateral: s * 7 });
      for (let k = 0; k < 7; k++)
        put({ d: d - 30 + k * 5, kind: LANTERN, size: 0.95, lateral: s * 5.6 });
      put({ d: d + 4, kind: SHRINE, size: 1.1, lateral: s * 10 });
      put({ d: d + 14, kind: ANCIENT, size, lateral: s * 22 });
    } else {
      // By the road the country's own wayside place (a chapel, a cross, a dovecote; a domed
      // shrine in the dry countries, a thatched shelter in the hut countries), a bench under
      // the old tree behind it.
      const v = hash2(c, 4405);
      const kind =
        style === 'adobe'
          ? DOME
          : style === 'hut'
            ? SHELTER
            : v < 0.4
              ? CHAPEL
              : v < 0.7
                ? WAYSIDE_CROSS
                : DOVECOTE;
      put({ d: d + 2, kind, size: 1, lateral: s * (kind === WAYSIDE_CROSS ? 8 : 11) });
      if (kind !== SHELTER) put({ d: d + 12, kind: 'bench', size: 1, lateral: s * 15 });
      if (!frosty(course, d)) put({ d: d + 14, kind: ANCIENT_WEST, size, lateral: s * 22 });
    }
  }
  // A lone ancient tree in the fields, now and then.
  const LONE_M = 1500;
  for (let c = Math.floor(course.origin / LONE_M) - 1; c * LONE_M < course.length + LONE_M; c++) {
    if (hash2(c, 4501) > 0.4) continue;
    const d = (c + 0.2 + 0.6 * hash2(c, 4502)) * LONE_M;
    const s = hash2(c, 4503) < 0.5 ? -1 : 1;
    const lat = 26 + 40 * hash2(c, 4504);
    if (!clear(course, places, d, s, lat - 12, lat + 12) || frosty(course, d)) continue;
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
