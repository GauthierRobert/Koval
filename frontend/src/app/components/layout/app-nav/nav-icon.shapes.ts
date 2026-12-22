import { circle, IconShape } from '../../shared/icon/icon-shape';
import { NavIconName } from './nav-config';

/** Closed gear outline: `teeth` flat-topped teeth between radius `r` and `r + depth`. */
function gear(cx: number, cy: number, r: number, depth: number, teeth: number): string {
  const step = (Math.PI * 2) / teeth;
  const pt = (radius: number, a: number) =>
    `${(cx + radius * Math.cos(a)).toFixed(2)} ${(cy + radius * Math.sin(a)).toFixed(2)}`;
  const parts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    parts.push(
      pt(r, a - step * 0.3),
      pt(r + depth, a - step * 0.18),
      pt(r + depth, a + step * 0.18),
      pt(r, a + step * 0.3),
    );
  }
  return `M${parts.join('L')}Z`;
}

/** Horizontal pill, 3.5 high, starting at (x, y) and `w` wide. */
function pill(x: number, y: number, w: number): string {
  return `M${x + 1.75} ${y}h${w - 3.5}a1.75 1.75 0 0 1 0 3.5h${3.5 - w}a1.75 1.75 0 0 1 0-3.5Z`;
}

const CARD = 'M5 4.5h14a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2Z';
const WORKOUT = 'M3 20v-5h3.5V9H10v3h3.5V4.5H17V13h4v7';
const FLAG = 'M5 4h14l-2.5 4.5L19 13H5';
const FORM_CURVE = 'M3 15.5l5-4 4 3 8.5-8';
const THRESHOLD_CURVE = 'M3 18.5c4 0 6-2 8-5.5s4-7 10-7';
const SHOE =
  'M3.5 17.5c0-3 .3-5.6 1.2-8.5l3.6 1.3c1.4.5 2.8-.2 3.3-1.6l.4-1.2 3.2 3c1.6 1.5 3.3 2.2 5.4 2.6 1 .2 1.9 1.1 1.9 2.2v2.2a1.5 1.5 0 0 1-1.5 1.5h-16a1.5 1.5 0 0 1-1.5-1.5Z';
const WHISTLE =
  'M14.4 13H20a1.5 1.5 0 0 0 1.5-1.5V10A1.5 1.5 0 0 0 20 8.5H9A5.5 5.5 0 1 0 14.4 13Z';
const TAG =
  'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z';
const BOLT = 'M13.5 2.5 4.5 13.5h7l-1 8 9-11h-7l1-8Z';
const BIKE_FRAME = 'M5.5 16 9 9.5h7L11 16Z';
const BELL = 'M6 9a6 6 0 0 1 12 0c0 6.5 2.5 8.5 2.5 8.5h-17S6 15.5 6 9Z';
const STAR = 'M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9Z';
const CUP = 'M7 3.5h10V9a5 5 0 0 1-10 0Z';
const HEART = 'M19.5 12.6 12 20l-7.5-7.4A4.6 4.6 0 0 1 12 6.2a4.6 4.6 0 0 1 7.5 6.4Z';
const PLUG = 'M6 7.5h12V11a6 6 0 0 1-12 0Z';
const DOOR = 'M4.5 5A1.5 1.5 0 0 1 6 3.5h6.5v17H6A1.5 1.5 0 0 1 4.5 19Z';
const MOON = 'M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.5 6.5 0 0 0 10 10Z';
const NEEDLE_N = 'm15.5 8.5-2 5-3-3Z';
const VOLUME_BARS = [
  'M4.5 20.5V13a1 1 0 0 1 1-1h1.5a1 1 0 0 1 1 1v7.5',
  'M10.5 20.5V5.5a1 1 0 0 1 1-1H13a1 1 0 0 1 1 1v15',
  'M16.5 20.5V10a1 1 0 0 1 1-1H19a1 1 0 0 1 1 1v10.5',
];

/**
 * Koval navigation glyphs. Same grid and layering as the sport icons: line
 * work plus a soft tint, with icons drawn from the app's own vocabulary
 * (workout profiles, form curves, threshold crossings, zone arcs…).
 */
export const NAV_ICON_SHAPES: Record<NavIconName, IconShape> = {
  // Dashboard: home with the athlete's pulse inside.
  home: {
    tint: ['M5 9.5 12 4l7 5.5v11H5Z'],
    stroke: [
      'M3 11 12 3.5l9 7.5',
      'M5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V9.5',
      'M7.5 15h2l1.4-2.8 2 5 1.4-2.2h2.2',
    ],
  },
  calendar: {
    tint: ['M3 6.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3H3Z'],
    stroke: ['M8 2.5v3', 'M16 2.5v3', CARD, 'M3 9.5h18'],
    solid: [
      circle(8, 13.5, 1),
      circle(12, 13.5, 1),
      circle(16, 13.5, 1),
      circle(8, 17, 1),
      circle(12, 17, 1),
    ],
  },
  // Workouts: an interval profile, like the builder chart.
  workout: {
    tint: [`${WORKOUT}Z`],
    stroke: ['M2 20h20', WORKOUT],
  },
  // Plans: training blocks laid out over the weeks; done blocks are tinted.
  plan: {
    tint: [pill(3, 4.5, 9), pill(7, 10.25, 10)],
    stroke: [pill(3, 4.5, 9), pill(7, 10.25, 10), pill(11, 16, 10)],
  },
  history: {
    tint: [circle(12, 12, 5)],
    stroke: ['M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.5', 'M3.5 4v4.5H8', 'M12 7.5V12l3 2'],
  },
  // Goals: a dart landing in the bullseye.
  target: {
    tint: [circle(11, 13, 4)],
    stroke: [circle(11, 13, 8), circle(11, 13, 4), 'M11 13l9-9', 'M17.5 3v3.5H21'],
    solid: [circle(11, 13, 1.4)],
  },
  // Races: chequered finish flag.
  flag: {
    tint: [`${FLAG}Z`],
    stroke: ['M5 21.5V3', FLAG],
    solid: ['M5 4h4.5v4.5H5Z', 'M9.5 8.5H14V13H9.5Z', 'M14 4h5l-2.5 4.5H14Z'],
  },
  // Pacing: a stopwatch with the split it is chasing.
  stopwatch: {
    tint: ['M12 13.5V6a7.5 7.5 0 0 1 5.3 2.2Z'],
    stroke: [circle(12, 13.5, 7.5), 'M10 2.5h4', 'M12 2.5V6', 'M18.5 6.5 20 5', 'M12 13.5l3-3'],
  },
  sliders: {
    stroke: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
    solid: [circle(9, 7, 2.3), circle(15.5, 12, 2.3), circle(7, 17, 2.3)],
  },
  // Form: the fitness curve climbing, with the area under it.
  trending: {
    tint: [`${FORM_CURVE}V20H3Z`],
    stroke: [FORM_CURVE, 'M16 6.5h4.5V11', 'M3 20.5h18'],
  },
  zap: {
    tint: [BOLT],
    stroke: [BOLT],
  },
  bike: {
    tint: [BIKE_FRAME],
    stroke: [
      circle(5.5, 16, 3.5),
      circle(18.5, 16, 3.5),
      BIKE_FRAME,
      'M11 16 8.2 7',
      'M6.8 7h3',
      'M18.5 16 15 7h2',
    ],
    solid: [circle(11, 16, 1)],
  },
  // Running analytics: a running shoe.
  shoe: {
    tint: ['M3.5 16.5H22v1a1.5 1.5 0 0 1-1.5 1.5h-16a1.5 1.5 0 0 1-1.5-1.5Z'],
    stroke: [SHOE, 'M3.5 16.5H22', 'M12.3 10.3 14 9', 'M14 12l1.7-1.3'],
  },
  // Scatter plot: axes, a fitted line and three points around it.
  scatter: {
    tint: [circle(8, 15, 1.8), circle(12.5, 10.5, 1.8), circle(17.5, 7, 1.8)],
    stroke: [
      'M3.5 3.5v17h17',
      'M6.5 17.5 19.5 5.5',
      circle(8, 15, 1.8),
      circle(12.5, 10.5, 1.8),
      circle(17.5, 7, 1.8),
    ],
  },
  'bar-chart': {
    tint: VOLUME_BARS.map((d) => `${d}Z`),
    stroke: ['M3 20.5h18', ...VOLUME_BARS],
  },
  trophy: {
    tint: [CUP],
    stroke: [CUP, 'M8 21h8', 'M12 14v7', 'M17 5h3v2a3 3 0 0 1-3 3', 'M7 5H4v2a3 3 0 0 0 3 3'],
  },
  heart: {
    tint: [HEART],
    stroke: [HEART, 'M3.5 12h4l1.5-3 3 6 1.5-3h7'],
  },
  // Thresholds: a rising curve crossing the threshold line.
  threshold: {
    tint: [`${THRESHOLD_CURVE}V21H3Z`],
    stroke: [THRESHOLD_CURVE, 'M3 13h3', 'M15 13h2.5', 'M20 13h1'],
    solid: [circle(11, 13, 2)],
  },
  users: {
    tint: [circle(12, 8, 3.2), 'M6.5 20a5.5 5.5 0 0 1 11 0Z'],
    stroke: [
      circle(12, 8, 3.2),
      'M6.5 20a5.5 5.5 0 0 1 11 0',
      circle(5, 10.5, 2.2),
      circle(19, 10.5, 2.2),
      'M2 19a4 4 0 0 1 3-3.9',
      'M22 19a4 4 0 0 0-3-3.9',
    ],
  },
  // Coaching: an actual whistle.
  whistle: {
    tint: [WHISTLE],
    stroke: [WHISTLE, 'M5 10.2 3 4'],
    solid: [circle(9, 14, 1.7)],
  },
  tag: {
    tint: [TAG],
    stroke: [TAG],
    solid: [circle(7.5, 7.5, 1.6)],
  },
  // Zones: a segmented intensity arc.
  zones: {
    tint: ['M4 16a8 8 0 0 1 16 0Z'],
    stroke: [
      'M4 16A8 8 0 0 1 5.87 10.86',
      'M6.86 9.87A8 8 0 0 1 11.3 8.03',
      'M12.7 8.03A8 8 0 0 1 17.14 9.87',
      'M18.13 10.86A8 8 0 0 1 20 16',
      'M12 16l3.5-5',
      'M3 20h18',
    ],
    solid: [circle(12, 16, 1.6)],
  },
  compass: {
    tint: [circle(12, 12, 9)],
    stroke: [circle(12, 12, 9), 'm15.5 8.5-2 5-5 2 2-5Z'],
    solid: [NEEDLE_N],
  },
  sparkles: {
    tint: [STAR],
    stroke: [STAR],
    solid: ['M19 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z', circle(19, 4.5, 1.2)],
  },
  settings: {
    tint: [gear(12, 12, 7, 2.2, 8)],
    stroke: [gear(12, 12, 7, 2.2, 8), circle(12, 12, 3)],
  },
  // Connected apps: a plug.
  link: {
    tint: [PLUG],
    stroke: ['M9 3v4.5', 'M15 3v4.5', PLUG, 'M12 17v4.5'],
  },
  'id-card': {
    tint: [circle(9, 11, 2.2), 'M6 16a3 3 0 0 1 6 0Z'],
    stroke: [
      'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
      circle(9, 11, 2.2),
      'M6 16a3 3 0 0 1 6 0',
      'M15 10h4',
      'M15 14h3',
    ],
  },
  bell: {
    tint: [BELL],
    stroke: [BELL, 'M10.3 21a1.9 1.9 0 0 0 3.4 0'],
  },
  logout: {
    tint: [DOOR],
    stroke: [
      'M14.5 3.5H6A1.5 1.5 0 0 0 4.5 5v14A1.5 1.5 0 0 0 6 20.5h8.5',
      'M10 12h11',
      'm17.5 8.5 3.5 3.5-3.5 3.5',
    ],
  },
  sun: {
    tint: [circle(12, 12, 4.5)],
    stroke: [
      circle(12, 12, 4.5),
      'M12 2v2',
      'M12 20v2',
      'M4.9 4.9l1.4 1.4',
      'M17.7 17.7l1.4 1.4',
      'M2 12h2',
      'M20 12h2',
      'M4.9 19.1l1.4-1.4',
      'M17.7 6.3l1.4-1.4',
    ],
  },
  moon: {
    tint: [MOON],
    stroke: [MOON],
    solid: ['M17 3l.6 1.6 1.6.6-1.6.6L17 7.4l-.6-1.6-1.6-.6 1.6-.6Z'],
  },
  search: {
    tint: [circle(10.5, 10.5, 6.5)],
    stroke: [circle(10.5, 10.5, 6.5), 'm21 21-5.5-5.5'],
  },
  plus: { stroke: ['M12 5v14', 'M5 12h14'] },
  menu: { stroke: ['M4 6h16', 'M4 12h16', 'M4 18h10'] },
  'chevrons-left': { stroke: ['m11 17-5-5 5-5', 'm18 17-5-5 5-5'] },
  'chevron-down': { stroke: ['m6 9 6 6 6-6'] },
  globe: {
    tint: ['M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z'],
    stroke: [circle(12, 12, 9), 'M3 12h18', 'M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z'],
  },
  more: {
    stroke: [],
    solid: [circle(5, 12, 1.6), circle(12, 12, 1.6), circle(19, 12, 1.6)],
  },
};
