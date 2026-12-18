import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { designOf } from '../maps/world/road-design';
import { WORLD, WORLD_INDEX } from '../maps/world/world-map';
import {
  labelStart,
  miniMapGeometry,
  labelBox,
  placeLabel,
  profileGeometry,
  smoothPath,
  worldGeometry,
} from './map-geometry';

describe('placeLabel', () => {
  const project = (x: number, y: number) => ({ x: 100 + x / 26, y: 100 - y / 26 });

  it('writes a name where no road leaves its place, inside the map', () => {
    for (const node of WORLD.nodes) {
      const at = { x: 100, y: 100 };
      const here = (x: number, y: number) => project(x - node.x, y - node.y);
      const label = placeLabel(node, here);
      const width = node.name.length * 5;
      const from = labelStart(label, width);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(from + width).toBeLessThanOrEqual(200);
      // No road sets off through the middle of the name.
      const mid = Math.atan2(label.y - 3.5 - at.y, from + width / 2 - at.x);
      for (const road of WORLD_INDEX.roadsAt(node.id)) {
        const plan = designOf(road).plan;
        const out = road.from === node.id ? plan : [...plan].reverse();
        const far =
          out.find((p) => Math.hypot(p[0] - node.x, p[1] - node.y) > 350) ?? out[out.length - 1];
        const p = here(far[0], far[1]);
        const heading = Math.atan2(p.y - at.y, p.x - at.x);
        const turn = Math.abs(Math.atan2(Math.sin(mid - heading), Math.cos(mid - heading)));
        if (WORLD_INDEX.roadsAt(node.id).length <= 3) expect(turn).toBeGreaterThan(0.3);
      }
    }
  });
});

describe('map geometry', () => {
  const session = new GameSession({ node: 'L1' }, 75, undefined, 1);
  const track = session.track;

  it('draws the ride and the roads around the rider on the mini-map', () => {
    const here = track.sample(0);
    const geo = miniMapGeometry(track, { x: here.x, y: here.y });
    expect(geo.next.startsWith('M')).toBe(true);
    expect(geo.roads.length).toBeGreaterThan(0);
    expect(geo.places.length).toBeGreaterThan(0);
    const start = geo.start!;
    expect(start.x).toBeCloseTo(100, 0);
    expect(start.y).toBeCloseTo(100, 0);
  });

  it('never writes the name of a place over the name of its neighbour', () => {
    // The Paterberg and Malmedet are close enough for their names to meet.
    const close = new GameSession({ node: 'A6', road: 'A6-A7' }, 75, undefined, 1).track;
    const top = WORLD.nodes.find((n) => n.id === 'A7')!;
    const geo = miniMapGeometry(close, { x: top.x, y: top.y }, 4500);
    const boxes = geo.places.flatMap((p) => (p.label ? [labelBox(p.label, p.name)] : []));
    expect(boxes.length).toBeGreaterThan(2);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const apart =
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, `${i} and ${j}`).toBe(true);
      }
    // The place the map is centred on keeps its name.
    expect(geo.places.find((p) => p.name === 'Paterberg')?.label).not.toBeNull();
    // No name touches the edge of the map, where its tall letters would be cut.
    for (const box of boxes) {
      expect(Math.min(box.left, box.top)).toBeGreaterThanOrEqual(3);
      expect(Math.max(box.right, box.bottom)).toBeLessThanOrEqual(197);
    }
  });

  it('puts higher points higher on the profile and marks the junction ahead', () => {
    const geo = profileGeometry(track, session.climbs, 0, track.end);
    expect(geo.yAt(geo.maxZ)).toBeLessThan(geo.yAt(geo.minZ));
    expect(geo.xAt(track.end)).toBe(geo.width);
    expect(geo.junctions.length).toBe(track.heldLegs.length - 1);
  });

  it('draws the whole world once, every place and road on it', () => {
    const geo = worldGeometry();
    expect(geo.places).toHaveLength(WORLD.nodes.length);
    expect(geo.roads).toHaveLength(WORLD.roads.length);
    const [, , w, h] = geo.viewBox.split(' ').map(Number);
    for (const p of geo.places) {
      expect(p.at.x).toBeGreaterThanOrEqual(0);
      expect(p.at.x).toBeLessThanOrEqual(w);
      expect(p.at.y).toBeGreaterThanOrEqual(0);
      expect(p.at.y).toBeLessThanOrEqual(h);
    }
    expect(worldGeometry()).toBe(geo);
  });

  it('draws a road as a curve through every point of its plan', () => {
    const straight = smoothPath([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
    ]);
    // Three points in a line: every control point lies on it, and the curve ends at each.
    expect(straight.startsWith('M0 0C')).toBe(true);
    const numbers = straight.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
    expect(numbers.filter((_, i) => i % 2 === 1).every((y) => y === 0)).toBe(true);
    expect(straight).toContain(' 10 0C');
    expect(straight.endsWith(' 20 0')).toBe(true);
    // A bend never swings far outside the corner it rounds.
    const bend = smoothPath([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    const all = bend.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
    expect(Math.max(...all)).toBeLessThan(13);
    expect(Math.min(...all)).toBeGreaterThan(-3);
    expect(smoothPath([{ x: 1, y: 1 }])).toBe('');
  });
});
