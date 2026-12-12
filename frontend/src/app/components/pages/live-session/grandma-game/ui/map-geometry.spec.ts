import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { WORLD } from '../maps/world/world-map';
import { miniMapGeometry, profileGeometry, worldGeometry } from './map-geometry';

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
});
