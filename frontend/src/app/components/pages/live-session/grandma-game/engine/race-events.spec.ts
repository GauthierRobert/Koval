import { describe, expect, it } from 'vitest';
import { EVENT_DEFS, EventDirector, EventKind, repeatAfter } from './race-events';

const ALL = Object.keys(EVENT_DEFS) as EventKind[];
const flat = { gradient: 0, gap: 30 };

describe('EventDirector', () => {
  it('starts the first event after ~45 s and spaces them out', () => {
    const director = new EventDirector(ALL, 42);
    const starts: number[] = [];
    for (let t = 0; t < 3600; t += 0.5) {
      director.update(t, flat).forEach((e) => {
        if (EVENT_DEFS[e.kind].channel === 'main') starts.push(t);
      });
    }
    expect(starts[0]).toBeGreaterThanOrEqual(45);
    expect(starts[0]).toBeLessThan(60);
    // Something every couple of minutes: neither a quiet hour nor a string of mishaps.
    expect(starts.length).toBeGreaterThan(18);
    expect(starts.length).toBeLessThan(36);
    for (let i = 1; i < starts.length; i++)
      expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(75);
  });

  it('waits for the rider to move: nothing happens to a bike standing still', () => {
    const director = new EventDirector(ALL, 42);
    for (let t = 0; t < 600; t += 0.5)
      expect(director.update(t, { ...flat, speed: 0.5 })).toEqual([]);
    expect(director.update(600, { ...flat, speed: 6 }).length).toBeGreaterThan(0);
  });

  it('is deterministic for a seed', () => {
    const run = (seed: number) => {
      const d = new EventDirector(ALL, seed);
      const kinds: string[] = [];
      for (let t = 0; t < 400; t += 1) d.update(t, flat).forEach((e) => kinds.push(e.kind));
      return kinds;
    };
    expect(run(7)).toEqual(run(7));
  });

  it('respects event requirements', () => {
    const director = new EventDirector(['spectators'], 1);
    expect(director.update(50, flat)).toEqual([]);
    expect(director.update(56, { gradient: 0.08, gap: 30 }).map((e) => e.kind)).toEqual([
      'spectators',
    ]);
  });

  it('lets an event rest before it happens again, the rarer the longer', () => {
    // A country with two events of its own: they used to take turns every minute.
    const director = new EventDirector(['selfie', 'puncture', 'headwind'], 5);
    const starts: Partial<Record<EventKind, number[]>> = {};
    for (let t = 0; t < 3600; t += 0.5)
      director.update(t, flat).forEach((e) => (starts[e.kind] ??= []).push(t));
    for (const kind of ['selfie', 'puncture', 'headwind'] as EventKind[]) {
      const times = starts[kind] ?? [];
      expect(times.length, kind).toBeGreaterThan(1);
      for (let i = 1; i < times.length; i++)
        expect(times[i] - times[i - 1], kind).toBeGreaterThanOrEqual(repeatAfter(kind));
    }
    expect(repeatAfter('puncture')).toBeGreaterThan(repeatAfter('selfie'));
    expect(starts.selfie!.length).toBeGreaterThan(starts.puncture!.length);
  });

  it('combines effects and expires events', () => {
    const director = new EventDirector(ALL, 3);
    director.start('cows', 0);
    director.start('tailwind', 0);
    const fx = director.effects(1);
    expect(fx.grandmaPowerFactor).toBeLessThan(1);
    expect(fx.windMs).toBeGreaterThan(0);
    director.update(100, flat);
    expect(director.activeEvents.find((e) => e.kind === 'cows')).toBeUndefined();
  });
});
