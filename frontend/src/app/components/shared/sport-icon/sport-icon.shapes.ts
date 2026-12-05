import { circle, IconShape } from '../icon/icon-shape';

/** Ball with a flat base. */
const KETTLEBELL = 'M8 21h8A6.3 6.3 0 1 0 8 21Z';

export type Sport = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' | 'GYM';

/**
 * Koval sport glyphs: athletes in motion, all heading right (forward = time
 * on every chart of the app), each with a tinted "energy" layer.
 */
export const SPORT_SHAPES: Record<Sport, IconShape> = {
  // Rider tucked in an aero position: the back is one long arc from saddle to
  // bars, wheels carry the tint so the bike still reads at 11 px.
  CYCLING: {
    tint: [circle(5, 17, 4), circle(19, 17, 4)],
    stroke: [
      circle(5, 17, 4),
      circle(19, 17, 4),
      'M5 17 9 10.5h6.5L19 17',
      'M9 10.5 12 17',
      'M9 10.5c1.6-3.4 4.8-4.8 7.6-3.6L15.5 10.5',
    ],
    solid: [circle(18.6, 4.6, 1.7)],
  },
  // Runner at full stride, leaning into the run, with speed streaks behind.
  RUNNING: {
    tint: ['M1.5 10.5h4.5', 'M2.5 14.5h3.5'],
    stroke: [
      'M14 7.5 11 13.5',
      'M13.6 8.3l3.2 2.4 2.4-1.9',
      'M13.6 8.3 10 9.6l-1.8 2.8',
      'M11 13.5l3.4 2.4-1.2 5.1',
      'M11 13.5 8.5 17.5H4.5',
      'M1.5 10.5h4.5',
      'M2.5 14.5h3.5',
    ],
    solid: [circle(15.7, 4.4, 2)],
  },
  // Front crawl: the recovery arm sweeps over the head, the water is tinted.
  SWIMMING: {
    tint: ['M2 16c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0V20.5H2Z'],
    stroke: [
      'M2 16c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0',
      'M9.5 12.5c1.5-5 7.5-7.5 12-4',
      'M9.5 12.5 15 13',
    ],
    solid: [circle(6.5, 11.5, 2.2)],
  },
  // Brick = bike straight into run: a wheel handing over to a forward stride.
  BRICK: {
    tint: [circle(7, 14, 5)],
    stroke: [circle(7, 14, 5), 'm13.5 9 4.5 5-4.5 5', 'm18 9 4.5 5-4.5 5'],
    solid: [circle(7, 14, 1.6)],
  },
  // Kettlebell instead of the usual dumbbell.
  GYM: {
    tint: [KETTLEBELL],
    stroke: [KETTLEBELL, 'M8.2 10.4 6.9 7.1A2 2 0 0 1 8.8 4.5h6.4a2 2 0 0 1 1.9 2.6l-1.3 3.3'],
  },
};
