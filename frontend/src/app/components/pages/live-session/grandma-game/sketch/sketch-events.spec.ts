import { describe, expect, it } from 'vitest';
import { eventActors } from './sketch-events';
import type { WorldView } from './sketch-world';

function view(kind: string, progress: number, riderD = 1003): WorldView {
  return {
    riderD,
    grandmaGap: 2,
    events: [{ id: 7, kind, progress }],
  } as unknown as WorldView;
}

describe('eventActors', () => {
  it('lines the road with a crowd from behind the riders to well ahead', () => {
    const fans = eventActors(view('spectators', 0.5));
    const ahead = fans.map((f) => f.ahead);
    // Still there beside the rider and until the camera, 6.5 m behind, has passed them.
    expect(Math.min(...ahead)).toBeLessThan(-6.5);
    expect(Math.max(...ahead)).toBeGreaterThan(55);
    expect(fans.every((f) => f.kind === 'fan')).toBe(true);
  });

  it('keeps each fan where they stand as the rider moves on', () => {
    const at = (riderD: number) =>
      eventActors(view('spectators', 0.5, riderD)).map((f) => ({
        d: Math.round(riderD + f.ahead),
        lateral: f.lateral,
      }));
    const before = at(1003);
    const after = at(1009);
    const shared = after.filter((f) => before.some((b) => b.d === f.d));
    expect(shared.length).toBeGreaterThan(10);
    for (const f of shared)
      expect(before.find((b) => b.d === f.d)!.lateral).toBeCloseTo(f.lateral, 9);
  });

  it('thins the crowd out at its far end instead of cutting it', () => {
    const fans = eventActors(view('spectators', 0.5)).sort((a, b) => a.ahead - b.ahead);
    expect(fans[fans.length - 1].alpha).toBeLessThan(0.3);
    expect(fans.find((f) => f.ahead > 10 && f.ahead < 40)!.alpha).toBe(1);
  });

  it('brings every animal and vehicle in out of thin air, never at once', () => {
    for (const kind of ['cows', 'sheep', 'cat', 'iceCream', 'tractor', 'marmots', 'balloon']) {
      const start = eventActors(view(kind, 0));
      expect(start.length).toBeGreaterThan(0);
      for (const a of start) expect(a.alpha).toBe(0);
      expect(eventActors(view(kind, 0.5)).every((a) => a.alpha === 1)).toBe(true);
    }
  });
});
