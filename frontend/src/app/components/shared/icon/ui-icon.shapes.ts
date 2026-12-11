import { NAV_ICON_SHAPES } from '../../layout/app-nav/nav-icon.shapes';
import { circle, IconShape } from './icon-shape';

/** Five-pointed star centred on (cx, cy). */
function star(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

/** Rounded rectangle with its top-left corner at (x, y). */
function rect(x: number, y: number, w: number, h: number, r: number): string {
  return (
    `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}` +
    `a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}` +
    `v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`
  );
}

const STAR = star(12, 12.8, 9.5, 4.3);
const HEART = 'M19.5 12.6 12 20l-7.5-7.4A4.6 4.6 0 0 1 12 6.2a4.6 4.6 0 0 1 7.5 6.4Z';
const PENCIL = 'M15.5 4.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z';
const BOX_PENCIL = 'M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-3.5 1 1-3.5Z';
const TRAY_TINT = 'M3.5 15h17v3.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z';
const TRAY = 'M3.5 15v3.5a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V15';
const BUBBLE = 'M20.5 14.5a2 2 0 0 1-2 2H8l-4.5 4V5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2Z';
const DOC = 'M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8Z';
const CAN = 'M5.5 6.5h13l-1 13a2 2 0 0 1-2 1.5h-7a2 2 0 0 1-2-1.5Z';
const MOUNTAIN = 'M2.5 19.5 9 8.5l3.5 5.5 2.5-3.5 6.5 9Z';
const GAUGE = 'M4.5 18.5a9 9 0 1 1 15 0';
const CARD = 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z';
const CAL = 'M5 4.5h14a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2Z';
const CAL_HEAD = 'M3 6.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3H3Z';
const LOCK =
  'M6 11h12a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 6 11Z';
const CLIP_BOARD = 'M9 4.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6.5a2 2 0 0 0-2-2h-2';
const CLIP = 'M9.5 3h5a.5.5 0 0 1 .5.5V6H9V3.5a.5.5 0 0 1 .5-.5Z';
const TRIANGLE = 'M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z';
const BOTTLE = 'M9 6h6l1.5 3v10.5A1.5 1.5 0 0 1 15 21H9a1.5 1.5 0 0 1-1.5-1.5V9Z';
const PAPER = 'M6.5 14h11v7.5h-11Z';
const METRONOME = 'M9.5 3.5h5l4 17h-13Z';
const COLUMN_A =
  'M4.5 4h5A1.5 1.5 0 0 1 11 5.5v13A1.5 1.5 0 0 1 9.5 20h-5A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4Z';
const COLUMN_B =
  'M14.5 4h5A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 14.5 4Z';
const TABLE =
  'M5 3.5h14A1.5 1.5 0 0 1 20.5 5v14a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5Z';
const PLANE = 'M21.5 2.5 14.5 21.5l-4-8.5-8-4Z';
const PICTURE =
  'M5 3.5h14A1.5 1.5 0 0 1 20.5 5v14a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5Z';
const FUNNEL = 'M3.5 4.5h17l-6.5 8V19l-4 1.5v-8Z';
const CLOUD = 'M7.5 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5-1.4A4.7 4.7 0 0 0 7.5 18.5Z';
const CLOUD_HIGH =
  'M7.5 14.5h10a3.8 3.8 0 0 0 .6-7.6 5.8 5.8 0 0 0-11.1-1.3A4.5 4.5 0 0 0 7.5 14.5Z';
const CLOUD_LOW = 'M10 20.5h8a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6-1A4 4 0 0 0 10 20.5Z';
const CHART_LINE = 'm7 14 4-4 4 4 5-5';
const PLAY = 'M5.5 5a2 2 0 0 1 3-1.73l12 7a2 2 0 0 1 0 3.46l-12 7A2 2 0 0 1 5.5 19Z';
const PAUSE_A = rect(6, 4.5, 4.5, 15, 1.2);
const PAUSE_B = rect(13.5, 4.5, 4.5, 15, 1.2);
const STOP = rect(5, 5, 14, 14, 2.5);
const SKIP_FWD = 'M5 5.5v13a1 1 0 0 0 1.6.8l8.4-6.5a1 1 0 0 0 0-1.6L6.6 4.7A1 1 0 0 0 5 5.5Z';
const SKIP_BACK = 'M19 5.5v13a1 1 0 0 1-1.6.8L9 12.8a1 1 0 0 1 0-1.6l8.4-6.5A1 1 0 0 1 19 5.5Z';
const VIDEO_BODY = rect(2.5, 6, 13, 12, 2);
const VIDEO_LENS = 'M15.5 10.2 21.5 7v10l-6-3.2';
const SPEAKER = 'M11 5 6.5 9h-3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3l4.5 4Z';
const PIN = 'M18 2.5a3 3 0 0 0-3 3c0 2.2 3 5 3 5s3-2.8 3-5a3 3 0 0 0-3-3Z';
const ROCKET = 'M12 15 9 12c1.5-4.5 5-8 11.5-8.5C20 10 16.5 13.5 12 15Z';
const BIKE_FRAME = 'M5.5 16 9 9.5h7L11 16Z';
const CAMERA =
  'M4 7.5h3L8.5 5h7L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z';
const CANOPY = 'M3 12a9 9 0 0 1 18 0Z';
const ENVELOPE = 'M12 14.5C9 12.5 5.5 11 5.5 8.5a6.5 6.5 0 0 1 13 0c0 2.5-3.5 4-6.5 6Z';
const BASKET = rect(10, 18, 4, 3, 0.8);
const CUP = 'M5 9h11v4.5A4.5 4.5 0 0 1 11.5 18h-2A4.5 4.5 0 0 1 5 13.5z';
const SCOOP = 'M6.5 11a5.5 5.5 0 0 1 11 0Z';
const WRENCH =
  'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94Z';
const CAT = 'M4.5 13a7.5 7 0 0 0 15 0V3.5L15 7H9L4.5 3.5Z';
const PAW_PAD =
  'M12 12c-2.5 0-5 3-5 5.5 0 1.7 1.3 2.5 2.7 2.5.9 0 1.5-.5 2.3-.5s1.4.5 2.3.5c1.4 0 2.7-.8 2.7-2.5 0-2.5-2.5-5.5-5-5.5Z';
const PAW_TOES = [
  circle(5.5, 11, 1.8),
  circle(9, 6.8, 2),
  circle(15, 6.8, 2),
  circle(18.5, 11, 1.8),
];

const plain = (...stroke: string[]): IconShape => ({ stroke });

/**
 * Koval interface glyphs (buttons, menus, empty states, inline hints). Same
 * 24×24 grid and "line + tint" layering as the navigation and sport icons;
 * pure utility marks (chevrons, close, plus, check) stay line-only so they
 * remain crisp at 12 px.
 */
export const UI_ICON_SHAPES = {
  // — Utility marks —
  plus: plain('M12 5v14', 'M5 12h14'),
  check: plain('M4.5 12.5l5 5L19.5 7'),
  close: plain('M6 6l12 12', 'M18 6 6 18'),
  'chevron-left': plain('m15 18-6-6 6-6'),
  'chevron-right': plain('m9 18 6-6-6-6'),
  'chevron-down': plain('m6 9 6 6 6-6'),
  'chevron-up': plain('m18 15-6-6-6 6'),
  'arrow-right': plain('M4 12h16', 'm14 6 6 6-6 6'),
  'arrow-left': plain('M20 12H4', 'm10 6-6 6 6 6'),
  'arrow-up-right': plain('M7 17 17 7', 'M8.5 7H17v8.5'),
  'arrows-h': plain('M4 12h16', 'm7 9-3 3 3 3', 'm17 9 3 3-3 3'),
  expand: plain('M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'),
  undo: plain('M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'),
  redo: plain('m15 14 5-5-5-5', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'),
  repeat: plain(
    'M17 2.5 20.5 6 17 9.5',
    'M3.5 11.5V10a4 4 0 0 1 4-4h13',
    'M7 21.5 3.5 18 7 14.5',
    'M20.5 12.5V14a4 4 0 0 1-4 4h-13',
  ),
  activity: plain('M2 12h4l2.5-6 4.5 12 2.5-6H22'),
  link: plain(
    'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1',
    'M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1',
  ),
  paperclip: plain(
    'm21.4 11-9.2 9.2a6 6 0 0 1-8.5-8.5l8.6-8.6a4 4 0 1 1 5.7 5.7l-8.6 8.6a2 2 0 0 1-2.8-2.8l8.5-8.5',
  ),
  sort: plain('M4 6h15', 'M4 12h9', 'M4 18h6', 'M18 11v9', 'm15 17 3 3 3-3'),
  list: {
    stroke: ['M9 6h11', 'M9 12h11', 'M9 18h11'],
    solid: [circle(4.5, 6, 1.3), circle(4.5, 12, 1.3), circle(4.5, 18, 1.3)],
  },
  more: { stroke: [], solid: [circle(5, 12, 1.7), circle(12, 12, 1.7), circle(19, 12, 1.7)] },
  'more-vertical': {
    stroke: [],
    solid: [circle(12, 5, 1.7), circle(12, 12, 1.7), circle(12, 19, 1.7)],
  },
  grip: {
    stroke: [],
    solid: [
      circle(9, 6, 1.6),
      circle(15, 6, 1.6),
      circle(9, 12, 1.6),
      circle(15, 12, 1.6),
      circle(9, 18, 1.6),
      circle(15, 18, 1.6),
    ],
  },
  'alert-circle': {
    tint: [circle(12, 12, 9)],
    stroke: [circle(12, 12, 9), 'M12 7.5v5'],
    solid: [circle(12, 16.3, 1.1)],
  },
  'alert-triangle': {
    tint: [TRIANGLE],
    stroke: [TRIANGLE, 'M12 9v4.5'],
    solid: [circle(12, 17, 1.1)],
  },
  exclamation: { stroke: ['M12 4.5v9.5'], solid: [circle(12, 19, 1.4)] },

  // — Objects & actions —
  search: NAV_ICON_SHAPES.search,
  'zoom-in': {
    tint: [circle(10.5, 10.5, 6.5)],
    stroke: [circle(10.5, 10.5, 6.5), 'm21 21-5.5-5.5', 'M10.5 7.5v6', 'M7.5 10.5h6'],
  },
  filter: { tint: [FUNNEL], stroke: [FUNNEL] },
  edit: { tint: [PENCIL], stroke: [PENCIL, 'm13.5 6.5 3 3', 'M12.5 20h8'] },
  'edit-box': {
    tint: [BOX_PENCIL],
    stroke: ['M11 4.5H6a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h11.5a2 2 0 0 0 2-2v-5', BOX_PENCIL],
  },
  trash: {
    tint: [CAN],
    stroke: [
      'M3.5 6.5h17',
      'M9 6.5v-2A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5v2',
      CAN,
      'M10 11v5.5',
      'M14 11v5.5',
    ],
  },
  copy: {
    tint: ['M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z'],
    stroke: [
      'M15 5.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h.5',
      'M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z',
    ],
  },
  download: { tint: [TRAY_TINT], stroke: [TRAY, 'M12 3.5v11', 'm7.5 10 4.5 4.5 4.5-4.5'] },
  upload: { tint: [TRAY_TINT], stroke: [TRAY, 'M12 14.5v-11', 'M7.5 8 12 3.5 16.5 8'] },
  'external-link': {
    tint: ['M4 8a2 2 0 0 1 2-2h4.5L10 14l8-.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z'],
    stroke: [
      'M18 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5',
      'M14 4h6v6',
      'M10.5 13.5 20 4',
    ],
  },
  file: {
    tint: ['M14 2.5V8h5.5Z'],
    stroke: [DOC, 'M14 2.5V8h5.5', 'M8.5 13h7', 'M8.5 16.5h4'],
  },
  clipboard: {
    tint: [CLIP],
    stroke: [CLIP_BOARD, CLIP, 'M9 12h6', 'M9 16h4'],
  },
  'clipboard-check': {
    tint: [CLIP],
    stroke: [CLIP_BOARD, CLIP, 'm9 14 2 2 4-4'],
  },
  card: {
    tint: ['M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3H3Z'],
    stroke: [CARD, 'M3 10h18', 'M7 15h4'],
  },
  table: {
    tint: ['M3.5 5A1.5 1.5 0 0 1 5 3.5h14A1.5 1.5 0 0 1 20.5 5v4h-17Z'],
    stroke: [TABLE, 'M3.5 9h17', 'M3.5 15h17', 'M9.5 3.5v17'],
  },
  columns: { tint: [COLUMN_A], stroke: [COLUMN_A, COLUMN_B] },
  lock: {
    tint: [LOCK],
    stroke: [LOCK, 'M8 11V7.5a4 4 0 0 1 8 0V11'],
    solid: [circle(12, 15.8, 1.4)],
  },
  printer: {
    tint: [PAPER],
    stroke: [
      'M6.5 9V3h11v6',
      'M6.5 17.5h-2a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2',
      PAPER,
    ],
    solid: [circle(18, 12, 0.9)],
  },
  message: {
    tint: [BUBBLE],
    stroke: [BUBBLE],
    solid: [circle(8.5, 10, 1), circle(12, 10, 1), circle(15.5, 10, 1)],
  },
  send: { tint: [PLANE], stroke: [PLANE, 'M21.5 2.5 10.5 13'] },
  image: {
    tint: ['M3.5 18 9 12.5l4 4 2.5-2.5 5 5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19Z'],
    stroke: [PICTURE, 'M3.5 18 9 12.5l4 4 2.5-2.5 5 5'],
    solid: [circle(8.5, 8.5, 1.6)],
  },
  smile: {
    tint: [circle(12, 12, 9)],
    stroke: [circle(12, 12, 9), 'M8 14s1.5 2 4 2 4-2 4-2'],
    solid: [circle(9, 9.5, 1.1), circle(15, 9.5, 1.1)],
  },
  settings: NAV_ICON_SHAPES.settings,

  // — People —
  user: {
    tint: [circle(12, 8, 4), 'M4.5 20.5a7.5 7.5 0 0 1 15 0Z'],
    stroke: [circle(12, 8, 4), 'M4.5 20.5a7.5 7.5 0 0 1 15 0'],
  },
  'user-plus': {
    tint: [circle(9.5, 8, 3.5), 'M3 20a6.5 6.5 0 0 1 13 0Z'],
    stroke: [circle(9.5, 8, 3.5), 'M3 20a6.5 6.5 0 0 1 13 0', 'M19 8v6', 'M16 11h6'],
  },
  users: NAV_ICON_SHAPES.users,

  // — Time & planning —
  calendar: NAV_ICON_SHAPES.calendar,
  'calendar-check': {
    tint: [CAL_HEAD],
    stroke: ['M8 2.5v3', 'M16 2.5v3', CAL, 'M3 9.5h18', 'm9 15.5 2 2 4-4'],
  },
  clock: {
    tint: [circle(12, 12, 9)],
    stroke: [circle(12, 12, 9), 'M12 7v5l3.5 2'],
  },

  // — Sport & data —
  flag: NAV_ICON_SHAPES.flag,
  trophy: NAV_ICON_SHAPES.trophy,
  medal: {
    tint: [circle(12, 15, 5.5)],
    stroke: ['M7.5 2.5 10.5 9.8', 'M16.5 2.5l-3 7.3', circle(12, 15, 5.5)],
    solid: [star(12, 15.2, 2.6, 1.15)],
  },
  star: { tint: [STAR], stroke: [STAR] },
  heart: { tint: [HEART], stroke: [HEART] },
  bolt: NAV_ICON_SHAPES.zap,
  mountain: { tint: [MOUNTAIN], stroke: [MOUNTAIN] },
  gauge: {
    tint: [`${GAUGE}Z`],
    stroke: [GAUGE, 'M12 14l4-4'],
    solid: [circle(12, 14, 1.6)],
  },
  metronome: {
    tint: [METRONOME],
    stroke: [METRONOME, 'M12 16.5l3.5-10'],
    solid: [circle(12, 16.5, 1.4)],
  },
  bottle: {
    tint: [BOTTLE],
    stroke: ['M10 2.5h4V6h-4Z', BOTTLE, 'M7.5 12.5h9'],
  },
  shoe: NAV_ICON_SHAPES.shoe,
  workout: NAV_ICON_SHAPES.workout,
  'bar-chart': NAV_ICON_SHAPES['bar-chart'],
  'trending-up': NAV_ICON_SHAPES.trending,
  chart: {
    tint: [`${CHART_LINE}V17H7Z`],
    stroke: ['M3 3v18h18', CHART_LINE],
  },

  // — Weather —
  sun: NAV_ICON_SHAPES.sun,
  'cloud-sun': {
    tint: [CLOUD_LOW],
    stroke: [
      'M5.2 10.6A3 3 0 1 1 10.9 9',
      'M8 2.5v1',
      'M2.5 8h1',
      'M4.1 4.1l.7.7',
      'M11.9 4.1l-.7.7',
      CLOUD_LOW,
    ],
  },
  cloud: { tint: [CLOUD], stroke: [CLOUD] },
  fog: { tint: [CLOUD_HIGH], stroke: [CLOUD_HIGH, 'M5 18h14', 'M8 21.5h9'] },
  snow: {
    tint: [CLOUD_HIGH],
    stroke: [CLOUD_HIGH],
    solid: [circle(8, 18, 1), circle(12, 20.5, 1), circle(16, 18, 1)],
  },
  rain: {
    tint: [CLOUD_HIGH],
    stroke: [CLOUD_HIGH, 'M8.5 17.5 7.5 20.5', 'M12.5 17.5l-1 3', 'M16.5 17.5l-1 3'],
  },
  storm: { tint: [CLOUD_HIGH], stroke: [CLOUD_HIGH, 'm13 15.5-2.5 3.5h3.5L11.5 22.5'] },

  // — Ride & game —
  play: { tint: [PLAY], stroke: [PLAY] },
  pause: { tint: [PAUSE_A, PAUSE_B], stroke: [PAUSE_A, PAUSE_B] },
  stop: { tint: [STOP], stroke: [STOP] },
  'skip-forward': { tint: [SKIP_FWD], stroke: [SKIP_FWD, 'M19 5v14'] },
  'skip-back': { tint: [SKIP_BACK], stroke: [SKIP_BACK, 'M5 5v14'] },
  video: {
    tint: [VIDEO_BODY, `${VIDEO_LENS}Z`],
    stroke: [VIDEO_BODY, VIDEO_LENS],
  },
  camera: {
    tint: [CAMERA],
    stroke: [CAMERA, circle(12, 13, 3.5)],
    solid: [circle(18, 10, 0.9)],
  },
  volume: {
    tint: [SPEAKER],
    stroke: [SPEAKER, 'M15 9a4 4 0 0 1 0 6', 'M18 6a8.5 8.5 0 0 1 0 12'],
  },
  'volume-off': {
    tint: [SPEAKER],
    stroke: [SPEAKER, 'm16 9.5 5 5', 'm21 9.5-5 5'],
  },
  route: {
    tint: [circle(6, 18.5, 2.5), PIN],
    stroke: [
      circle(6, 18.5, 2.5),
      'M8.5 18.5H17a3.25 3.25 0 0 0 0-6.5H7a3.25 3.25 0 0 1 0-6.5h7',
      PIN,
    ],
    solid: [circle(18, 5.5, 1.1)],
  },
  sparkles: NAV_ICON_SHAPES.sparkles,
  rocket: {
    tint: [ROCKET],
    stroke: [
      ROCKET,
      'M9 12 5 11.5 7.5 8h4',
      'm12 15 .5 4 3.5-2.5v-4',
      'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z',
      circle(15.5, 8.5, 1.6),
    ],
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
  wind: plain(
    'M12.8 19.6A2 2 0 1 0 14 16H2.5',
    'M17.5 8a2.5 2.5 0 1 1 2 4h-17',
    'M9.8 4.4A2 2 0 1 1 11 8H2.5',
  ),
  maximize: plain('M14.5 3.5h6v6', 'M9.5 20.5h-6v-6', 'm20.5 3.5-7 7', 'm3.5 20.5 7-7'),
  minimize: plain('M4 14h6v6', 'M20 10h-6V4', 'm14 10 7-7', 'm3 21 7-7'),
  sliders: NAV_ICON_SHAPES.sliders,
  bluetooth: plain('m7 7 10 10-5 5V2l5 5L7 17'),
  timer: NAV_ICON_SHAPES.stopwatch,
  plug: NAV_ICON_SHAPES.link,
  espresso: {
    tint: [CUP],
    stroke: [
      CUP,
      'M16 10.5h1.2a2.4 2.4 0 0 1 0 4.8H15.6',
      'M4 21h13',
      'M8.5 3c-.9 1 .9 2 0 3.2',
      'M12 3c-.9 1 .9 2 0 3.2',
    ],
  },
  'ice-cream': {
    tint: [SCOOP],
    stroke: [SCOOP, 'M7.5 11 12 21.5 16.5 11', 'M9 14.5h6', 'M10.3 18h3.4'],
    solid: [circle(12, 3.8, 1.2)],
  },
  umbrella: {
    tint: [CANOPY],
    stroke: [
      CANOPY,
      'M12 2v1',
      'M12 3a14 14 0 0 0-3.5 9',
      'M12 3a14 14 0 0 1 3.5 9',
      'M12 12v6.5a2 2 0 0 1-4 0',
    ],
  },
  balloon: {
    tint: [ENVELOPE],
    stroke: [
      ENVELOPE,
      'M12 2c-2.5 3-2.5 9.5 0 12.5',
      'M12 2c2.5 3 2.5 9.5 0 12.5',
      'm10 13.2.8 4.8',
      'm14 13.2-.8 4.8',
      BASKET,
    ],
  },
  tool: { tint: [WRENCH], stroke: [WRENCH] },
  grandma: {
    tint: ['M7.31 9.5a4.8 4.8 0 0 1 9.38 0Z', circle(12, 3.9, 1.8)],
    stroke: [
      circle(12, 3.9, 1.8),
      circle(12, 10.5, 4.8),
      circle(9.9, 11.8, 1.5),
      circle(14.1, 11.8, 1.5),
      'M11.4 11.8h1.2',
      'M5 21.5a7 5 0 0 1 14 0',
    ],
  },
  paw: { tint: [PAW_PAD, ...PAW_TOES], stroke: [PAW_PAD, ...PAW_TOES] },
  cat: {
    tint: [CAT],
    stroke: [CAT, 'M2.5 15 7 15.5', 'M21.5 15 17 15.5'],
    solid: [circle(9.5, 12, 1), circle(14.5, 12, 1), 'M11 15h2l-1 1.2Z'],
  },
  ghost: {
    tint: ['M5 21V11a7 7 0 0 1 14 0v10l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2Z'],
    stroke: ['M5 21V11a7 7 0 0 1 14 0v10l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2Z'],
    solid: [circle(9.5, 11, 1.1), circle(14.5, 11, 1.1)],
  },
  bird: plain(
    'M2.5 10c3 0 5.5 1.5 9.5 5.5 4-4 6.5-5.5 9.5-5.5',
    'M4 4.5c1.2 0 2.2.6 3.5 2 1.3-1.4 2.3-2 3.5-2',
  ),
} satisfies Record<string, IconShape>;

export type UiIconName = keyof typeof UI_ICON_SHAPES;
