import { describe, expect, it } from 'vitest';
import { worldGeometry } from '../map-geometry';
import { nearestPlace, neighbourPlace } from './map-keys';

const GRID = [
  { id: 'centre', at: { x: 100, y: 100 } },
  { id: 'east', at: { x: 160, y: 104 } },
  { id: 'far-east', at: { x: 300, y: 100 } },
  { id: 'north-east', at: { x: 130, y: 20 } },
  { id: 'south', at: { x: 96, y: 170 } },
];

describe('neighbourPlace', () => {
  it('goes to the nearest place that way', () => {
    expect(neighbourPlace(GRID, 'centre', 'ArrowRight')).toBe('east');
    expect(neighbourPlace(GRID, 'east', 'ArrowRight')).toBe('far-east');
    expect(neighbourPlace(GRID, 'centre', 'ArrowDown')).toBe('south');
    expect(neighbourPlace(GRID, 'centre', 'ArrowUp')).toBe('north-east');
  });

  it('stays put when nothing lies that way, or the key is not an arrow', () => {
    expect(neighbourPlace(GRID, 'centre', 'ArrowLeft')).toBeNull();
    expect(neighbourPlace(GRID, 'centre', 'Enter')).toBeNull();
    expect(neighbourPlace(GRID, 'nowhere', 'ArrowRight')).toBeNull();
  });

  it('reaches every place of the world from any other with the arrow keys', () => {
    const places = worldGeometry().places;
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    const seen = new Set([places[0].id]);
    const queue = [places[0].id];
    while (queue.length) {
      const from = queue.pop()!;
      for (const key of keys) {
        const to = neighbourPlace(places, from, key);
        if (to && !seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
    expect(seen.size).toBe(places.length);
  });
});

describe('nearestPlace', () => {
  it('picks the closest place within reach', () => {
    expect(nearestPlace(GRID, { x: 150, y: 110 }, 30)).toBe('east');
    expect(nearestPlace(GRID, { x: 128, y: 100 }, 30)).toBe('centre');
    expect(nearestPlace(GRID, { x: 230, y: 100 }, 30)).toBeNull();
  });
});
