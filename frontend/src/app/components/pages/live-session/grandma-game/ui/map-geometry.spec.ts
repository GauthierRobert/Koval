import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { designOf } from '../maps/world/road-design';
import { WORLD, WORLD_INDEX } from '../maps/world/world-map';
import {
  gradeOf,
  keepBends,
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

describe('the mini-map follows the road exactly', () => {
  const session = new GameSession({ node: 'L1' }, 75, undefined, 1);
  const track = session.track;
  const leg = track.heldLegs[0];
  const here = track.sample(0);
  const geo = miniMapGeometry(track, { x: here.x, y: here.y });
  const scale = 200 / (2 * 2600);

  /** The points of an SVG path of M/L commands. */
  const pointsOf = (d: string) =>
    [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: +m[1], y: +m[2] }));
  const toSegment = (
    p: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => {
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = len2
      ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2))
      : 0;
    return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
  };

  it('keeps every bend the map can show: no point of the 5 m track strays from the line', () => {
    const line = pointsOf(geo.path || geo.next);
    expect(line.length).toBeGreaterThan(2);
    const drawn = geo.path ? track.heldLegs.slice(0, -1) : [track.heldLegs.at(-1)!];
    let worst = 0;
    for (const l of drawn)
      for (let i = 0; i < l.xs.length; i += 3) {
        const p = geo.project(l.xs[i], l.ys[i]);
        if (p.x < 0 || p.x > 200 || p.y < 0 || p.y > 200) continue;
        let best = Infinity;
        for (let k = 1; k < line.length; k++)
          best = Math.min(best, toSegment(p, line[k - 1], line[k]));
        worst = Math.max(worst, best);
      }
    // A third of a map unit (8 m) and the rounding of the coordinates.
    expect(worst).toBeLessThan(0.45);
  });

  it('marks every kilometre of the ride where the road really is after that distance', () => {
    expect(geo.kms.length).toBeGreaterThan(0);
    for (const mark of geo.kms) {
      const s = track.sample(mark.km * 1000);
      const p = geo.project(s.x, s.y);
      expect(Math.hypot(p.x - mark.at.x, p.y - mark.at.y)).toBeLessThan(0.5);
    }
    // One mark a kilometre apart along the road is never farther than a kilometre on the map.
    const byKm = [...geo.kms].sort((a, b) => a.km - b.km);
    for (let i = 1; i < byKm.length; i++)
      if (byKm[i].km === byKm[i - 1].km + 1)
        expect(
          Math.hypot(byKm[i].at.x - byKm[i - 1].at.x, byKm[i].at.y - byKm[i - 1].at.y),
        ).toBeLessThanOrEqual(1000 * scale + 0.5);
  });

  it('colours the road by its gradient', () => {
    expect(gradeOf(-0.05)).toBe('down');
    expect(gradeOf(0)).toBe('flat');
    expect(gradeOf(0.04)).toBe('up');
    expect(gradeOf(0.09)).toBe('steep');
    for (const stretch of geo.grades) expect(stretch.d.startsWith('M')).toBe(true);
    expect(geo.ground).toMatch(/^#[0-9a-f]{6}$/i);
    expect(leg.zs.length).toBe(leg.xs.length);
  });

  it('drops only the points a pen could not tell apart', () => {
    const pts = Array.from({ length: 200 }, (_, i) => ({ x: i, y: Math.sin(i / 10) * 20 }));
    const kept = keepBends(pts, 0.3);
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(199);
    expect(kept.length).toBeLessThan(pts.length);
    for (let k = 1; k < kept.length; k++)
      for (let i = kept[k - 1]; i <= kept[k]; i++)
        expect(toSegment(pts[i], pts[kept[k - 1]], pts[kept[k]])).toBeLessThanOrEqual(0.3 + 1e-9);
  });
});
