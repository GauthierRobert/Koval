import { describe, expect, it } from 'vitest';
import {
  beatsGhost,
  GhostCurve,
  ghostDistanceAt,
  GhostDuel,
  ghostDuration,
  GhostRecorder,
  isGhostCurve,
} from './ghost-ride';

/** A ride of `seconds` at a steady `speed` (m/s). */
function ride(seconds: number, speed: number): GhostCurve {
  const recorder = new GhostRecorder();
  for (let t = 0; t <= seconds; t += 1) recorder.sample(t, t * speed);
  return recorder.curve;
}

describe('ghost ride', () => {
  it('records the distance every five seconds and replays it', () => {
    const curve = ride(600, 8);
    expect(ghostDuration(curve)).toBe(600);
    expect(ghostDistanceAt(curve, 0)).toBe(0);
    expect(ghostDistanceAt(curve, 302.5)).toBeCloseTo(2420, 0);
    expect(ghostDistanceAt(curve, 601)).toBeNull();
  });

  it('survives slow frames: a long gap fills the missing samples', () => {
    const recorder = new GhostRecorder();
    recorder.sample(62, 500);
    expect(recorder.curve.dist.length).toBe(13);
  });

  it('needs five minutes to become a ghost', () => {
    expect(beatsGhost(ride(200, 12), undefined)).toBe(false);
    expect(beatsGhost(ride(400, 6), undefined)).toBe(true);
  });

  it('replaces the ghost only with a ride that is ahead of it and long enough', () => {
    const ghost = ride(1800, 8);
    expect(beatsGhost(ride(1800, 9), ghost)).toBe(true);
    expect(beatsGhost(ride(1800, 7), ghost)).toBe(false);
    // Fast but much shorter than the ghost: a sprint does not erase a real ride.
    expect(beatsGhost(ride(600, 12), ghost)).toBe(false);
    expect(beatsGhost(ride(1300, 9), ghost)).toBe(true);
  });

  it('rejects malformed stored curves', () => {
    expect(isGhostCurve({ step: 5, dist: [0, 40, 80] })).toBe(true);
    expect(isGhostCurve({ step: 0, dist: [0, 40] })).toBe(false);
    expect(isGhostCurve({ step: 5, dist: [0, 'x'] })).toBe(false);
    expect(isGhostCurve(null)).toBe(false);
  });
});

describe('GhostDuel', () => {
  it('tells when you pass the ghost and when it passes you, once each', () => {
    const duel = new GhostDuel();
    expect(duel.update(30)).toBeNull();
    expect(duel.update(2)).toBeNull();
    expect(duel.update(-6)).toBe('passed');
    expect(duel.update(-20)).toBeNull();
    expect(duel.update(-3)).toBeNull();
    expect(duel.update(8)).toBe('lost');
  });

  it('says nothing at the start or once the ghost ride is over', () => {
    const duel = new GhostDuel();
    expect(duel.update(-10)).toBeNull();
    expect(duel.update(null)).toBeNull();
    expect(duel.update(10)).toBeNull();
  });
});
