import { describe, expect, it } from 'vitest';
import { worldGeometry } from '../../map-geometry';
import { boxOf, placeLabels, regionLabels, splitName } from './world-labels';

const overlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('names on the world map', () => {
  const world = worldGeometry();
  const bounds = { width: world.width, height: world.height };
  const dots = world.places.map((p) => p.at);

  it('writes a long name on two lines of about the same length', () => {
    expect(splitName('Volcano')).toEqual(['Volcano']);
    expect(splitName('Scottish Highlands')).toEqual(['Scottish', 'Highlands']);
    expect(splitName('Hell of the North')).toEqual(['Hell of', 'the North']);
    expect(splitName('Supercalifragilistic')).toEqual(['Supercalifragilistic']);
  });

  // The map as a phone shows it (290 px, zoomed twice) and as a desktop does (507 px).
  it.each([
    ['a phone', 600 / (290 * 2)],
    ['a desktop', 600 / 507],
  ])('names every region on %s without one name covering another', (_, unit) => {
    const size = 11 * unit;
    const regions = world.regions.map((r) => ({ id: r.id, name: r.nameKey.slice(20), at: r.at }));
    const labels = regionLabels(regions, dots, size, bounds);
    expect(labels).toHaveLength(regions.length);
    const boxes = labels.map((label) => boxOf(label, size));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i], boxes[j]), `${labels[i].id} over ${labels[j].id}`).toBe(false);
      }
    }
  });

  it('names most places once zoomed in, never one over another or over a place', () => {
    const unit = 600 / (507 * 3.5);
    const size = 10 * unit;
    const radius = 4 * unit;
    const labels = placeLabels(world.places, dots, [], size, radius, bounds);
    expect(labels.length).toBeGreaterThan(world.places.length * 0.9);
    const boxes = labels.map((label) => boxOf(label, size));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i], boxes[j]), `${labels[i].id} over ${labels[j].id}`).toBe(false);
      }
      const own = world.places.find((p) => p.id === labels[i].id)!.at;
      const covered = dots.filter(
        (d) =>
          d !== own &&
          d.x > boxes[i].left &&
          d.x < boxes[i].right &&
          d.y > boxes[i].top &&
          d.y < boxes[i].bottom,
      );
      expect(covered, labels[i].id).toEqual([]);
    }
  });

  it('serves the first places first when room is short', () => {
    const a = { id: 'a', name: 'Alpha', at: { x: 100, y: 100 } };
    const b = { id: 'b', name: 'Beta', at: { x: 100, y: 108 } };
    const dots = [a.at, b.at];
    const anchors = (order: (typeof a)[]) =>
      placeLabels(order, dots, [], 10, 3, bounds).map((l) => `${l.id}:${l.anchor}`);
    // The first one has the usual side; the other makes do with what is left.
    expect(anchors([a, b])).toEqual(['a:start', 'b:end']);
    expect(anchors([b, a])).toEqual(['b:start', 'a:end']);
  });
});
