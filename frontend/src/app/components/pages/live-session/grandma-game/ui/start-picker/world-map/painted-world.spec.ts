import { describe, expect, it } from 'vitest';
import { WORLD } from '../../../maps/world/world-map';
import { onPicture, paintedWorld } from './painted-world';

describe('paintedWorld', () => {
  const world = paintedWorld();

  it('has every place, road and region on the picture', () => {
    expect(world.places).toHaveLength(WORLD.nodes.length);
    expect(world.roads).toHaveLength(WORLD.roads.length);
    for (const { at } of [...world.places, ...world.regions]) {
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(world.width);
      expect(at.y).toBeGreaterThan(0);
      expect(at.y).toBeLessThan(world.height);
    }
  });

  it('puts the middle of the diorama in the middle, north up, heights higher', () => {
    expect(onPicture(30_000, 20_000)).toEqual({ x: world.width / 2, y: world.height / 2 });
    expect(onPicture(30_000, 30_000).y).toBeLessThan(onPicture(30_000, 20_000).y);
    expect(onPicture(30_000, 20_000, 2000).y).toBeLessThan(world.height / 2);
  });
});
