import { describe, expect, it } from 'vitest';
import { RideScene } from './ride-scene';
import { canRide3d } from './ride3d-support';

describe('RideScene', () => {
  it('takes the 3D ride where the machine can carry it, else the painting', () => {
    const nothing = () => undefined;
    expect(new RideScene(nothing, undefined, undefined, undefined, () => true).engine).toBe(
      'godot',
    );
    expect(new RideScene(nothing, undefined, undefined, undefined, () => false).engine).toBe(
      'webgpu',
    );
  });

  it('lets the address decide', () => {
    expect(canRide3d('?picture=3d')).toBe(true);
    expect(canRide3d('?picture=painting')).toBe(false);
    // Tests run without a graphics card.
    expect(canRide3d('')).toBe(false);
  });
});
