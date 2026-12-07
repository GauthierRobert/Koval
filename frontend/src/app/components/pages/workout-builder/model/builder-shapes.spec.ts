import { describe, expect, it } from 'vitest';
import { isSet, WorkoutBlock } from '../../../../models/training.model';
import { shapeByKey, shapeIcon, shapesFor } from './builder-shapes';
import { BuilderSport } from './builder-presets';

const seconds = (b: WorkoutBlock) => b.durationSeconds ?? (b.distanceMeters ?? 0) / 1.5;

describe('builder shapes', () => {
  it.each<BuilderSport>(['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'])(
    'offers ten distinct shapes for %s, each making at least one block',
    (sport) => {
      const shapes = shapesFor(sport);
      expect(shapes).toHaveLength(10);
      expect(new Set(shapes.map((s) => s.key)).size).toBe(10);
      shapes.forEach((s) => expect(s.make().length).toBeGreaterThan(0));
    },
  );

  it('starts with a ramp up and ends with a ramp down, as plain ramps', () => {
    const shapes = shapesFor('CYCLING');
    const up = shapes[0].make()[0];
    const down = shapes[shapes.length - 1].make()[0];
    expect(up).toMatchObject({ type: 'RAMP', label: 'Ramp up' });
    expect(up.intensityEnd!).toBeGreaterThan(up.intensityStart!);
    expect(down).toMatchObject({ type: 'RAMP', label: 'Ramp down' });
    expect(down.intensityEnd!).toBeLessThan(down.intensityStart!);
  });

  it('gives a brick a transition instead of the build', () => {
    const keys = shapesFor('BRICK').map((s) => s.key);
    expect(keys).toContain('TRANSITION');
    expect(keys).not.toContain('BUILD');
  });

  it('makes swim shapes with distances, strokes and equipment', () => {
    const pull = shapeByKey('SWIMMING', 'PULL')!.make()[0];
    expect(pull).toMatchObject({ distanceMeters: 400, strokeType: 'PULL' });
    expect(pull.equipment).toEqual(['PULL_BUOY', 'PADDLES']);
    const set = shapeByKey('SWIMMING', 'INTERVALS')!.make()[0];
    expect(isSet(set)).toBe(true);
    expect(set.elements![0].sendOffSeconds).toBe(110);
  });

  it('returns fresh blocks on every call', () => {
    const shape = shapeByKey('CYCLING', 'STEADY')!;
    const a = shape.make()[0];
    a.intensityTarget = 1;
    expect(shape.make()[0].intensityTarget).toBe(75);
  });

  it('returns null for an unknown key', () => {
    expect(shapeByKey('CYCLING', 'KICK')).toBeNull();
  });
});

describe('shapeIcon', () => {
  it('draws one slope per block, colour taken from the hardest target', () => {
    const icon = shapeIcon(
      [
        {
          type: 'RAMP',
          label: 'Ramp up',
          durationSeconds: 300,
          intensityStart: 50,
          intensityEnd: 75,
        },
        { type: 'STEADY', label: 'Work', durationSeconds: 300, intensityTarget: 110 },
      ],
      seconds,
    );
    expect(icon.d.match(/M/g)).toHaveLength(2);
    expect(icon.pct).toBe(110);
  });

  it('draws at most three rounds of a repeat', () => {
    const icon = shapeIcon(shapeByKey('CYCLING', 'SPRINTS')!.make(), seconds);
    expect(icon.d.match(/M/g)).toHaveLength(6);
  });

  it('has no colour intensity for blocks without a target', () => {
    const icon = shapeIcon([{ type: 'FREE', label: 'Free', durationSeconds: 600 }], seconds);
    expect(icon.d).not.toBe('');
    expect(icon.pct).toBeNull();
  });

  it('is empty for no blocks', () => {
    expect(shapeIcon([], seconds)).toEqual({ d: '', pct: null });
  });
});
