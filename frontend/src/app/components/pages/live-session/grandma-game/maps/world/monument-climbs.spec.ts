import { describe, expect, it } from 'vitest';
import { WorldRoute } from '../../engine/world-route';
import {
  climbFigures,
  climbText,
  MonumentClimb,
  MONUMENT_CLIMB_IDS,
  MONUMENT_CLIMBS,
  monumentClimb,
} from './monument-climbs';
import { designOf, roadTrack } from './road-design';
import { WORLD, WORLD_INDEX } from './world-map';

/**
 * What the races publish: length (m), average and steepest gradient (%). Where a race gives
 * no steepest gradient (Saint-Roch, Wanne, Rosier, Capo Berta), the figure is the profile's.
 */
const PUBLISHED: Record<string, [length: number, average: number, steepest: number]> = {
  kwaremont: [2200, 4.2, 11.6],
  paterberg: [360, 12.9, 20.3],
  koppenberg: [600, 11.6, 22],
  kapelmuur: [1075, 9.3, 19.8],
  redoute: [2000, 8.9, 20],
  roche: [1300, 11, 16],
  stockeu: [1000, 12.5, 21],
  cipressa: [5600, 4.1, 9],
  poggio: [3700, 3.7, 8],
  ghisallo: [8600, 6.2, 14],
  sormano: [1900, 15.7, 25],
  taaienberg: [530, 6.6, 15.8],
  bosberg: [980, 5.8, 11],
  saintroch: [1000, 11.2, 17],
  wanne: [3600, 5.1, 9],
  rosier: [4400, 5.9, 8.5],
  saintnicolas: [1200, 8.6, 13],
  capoberta: [1800, 6.7, 9],
  civiglio: [4200, 9.7, 14],
  sanfermo: [2700, 7.2, 10],
};

/** The five-star sectors of Paris-Roubaix: length (m) and stars. */
const PAVE: Record<string, [length: number, stars: number]> = {
  arenberg: [2300, 5],
  pevele: [3000, 5],
  arbre: [2100, 5],
};
const CLIMBS = MONUMENT_CLIMB_IDS.filter((id) => !monumentClimb(id).pave);
const SECTORS = MONUMENT_CLIMB_IDS.filter((id) => monumentClimb(id).pave);

describe('the climbs of the Monuments', () => {
  it('are twenty climbs and three cobbled sectors', () => {
    expect([...CLIMBS].sort()).toEqual(Object.keys(PUBLISHED).sort());
    expect([...SECTORS].sort()).toEqual(Object.keys(PAVE).sort());
  });

  it.each(SECTORS)('%s is the sector the race rates: its length, its stars, all cobbled', (id) => {
    const climb: MonumentClimb = monumentClimb(id);
    const f = climbFigures(climb);
    expect([f.length, climb.pave]).toEqual(PAVE[id]);
    expect(climb.cobbles).toEqual([0, f.length]);
    // No hill: a false flat at most.
    for (const [, percent] of climb.profile) expect(Math.abs(percent)).toBeLessThanOrEqual(1);
  });

  it.each(CLIMBS)('%s has its published figures', (id) => {
    const [length, average, steepest] = PUBLISHED[id];
    const f = climbFigures(monumentClimb(id));
    expect(f.length).toBe(length);
    expect(f.gradient * 100).toBeCloseTo(average, 0);
    expect(Math.abs(f.gradient * 100 - average)).toBeLessThan(0.15);
    expect(f.steepest * 100).toBeCloseTo(steepest, 5);
  });

  it('are each on one road of the world, their top a place of their height', () => {
    for (const id of MONUMENT_CLIMB_IDS)
      expect(
        WORLD.roads.filter((r) => r.climb === id),
        id,
      ).toHaveLength(1);
  });

  const roads = WORLD.roads.filter((r) => r.climb);

  it.each(roads.map((r) => [r.climb!, r] as const))(
    '%s is on the road metre for metre',
    (id, road) => {
      const climb = monumentClimb(id);
      const figures = climbFigures(climb);
      const track = roadTrack(road);
      const design = designOf(road);
      const foot = Math.round(design.climb!.from * track.length);
      // The climb is the end of the road, exactly as long as it is.
      expect(track.length - foot).toBe(figures.length);
      expect(foot).toBeGreaterThanOrEqual(250);
      const top = WORLD_INDEX.node(road.to)!.z;
      expect(track.elevationAt(track.length)).toBeCloseTo(top, 1);
      expect(top - track.elevationAt(foot)).toBeCloseTo(figures.gain, 0);
      // Every stretch has its own gradient, the steepest ramp included.
      let at = foot;
      for (const [metres, percent] of climb.profile) {
        const middle = track.gradientAt(at + metres / 2) * 100;
        expect(middle, `${id} at ${at - foot} m`).toBeCloseTo(percent, 0);
        at += metres;
      }
      let steepest = 0;
      for (let d = foot; d <= track.length; d += 5)
        steepest = Math.max(steepest, track.gradientAt(d));
      expect(steepest * 100).toBeCloseTo(figures.steepest * 100, 0);
      // The way to the foot is ordinary road: nothing as steep as the climb's worst.
      for (let d = 0; d < foot - 40; d += 5)
        expect(Math.abs(track.gradientAt(d))).toBeLessThan(0.14);
    },
  );

  it('have their cobbles where they are', () => {
    for (const road of roads) {
      const climb = monumentClimb(road.climb!);
      const design = designOf(road);
      const track = roadTrack(road);
      const foot = design.climb!.from * track.length;
      if (!climb.cobbles) {
        expect(design.cobbles, road.climb).toEqual([]);
        continue;
      }
      const [[from, to]] = design.cobbles;
      expect(from * track.length - foot).toBeCloseTo(climb.cobbles[0], 0);
      expect(to * track.length - foot).toBeCloseTo(climb.cobbles[1], 0);
    }
  });

  it('are named and timed when ridden up, and only a descent the other way', () => {
    const road = WORLD.roads.find((r) => r.climb === 'paterberg')!;
    const up = new WorldRoute({ node: road.from, road: road.id }, 1).heldLegs[0];
    const named = up.climbs.filter((c) => c.id);
    expect(named).toHaveLength(1);
    expect(named[0]).toMatchObject({ name: 'Paterberg', id: 'paterberg', end: up.length });
    expect(named[0].end - named[0].start).toBe(360);
    expect(named[0].steepest).toBeCloseTo(0.203, 3);
    // No other climb runs into it.
    for (const c of up.climbs) if (!c.id) expect(c.end).toBeLessThanOrEqual(named[0].start);
    const down = new WorldRoute({ node: road.to, road: road.id }, 1).heldLegs[0];
    expect(down.reverse).toBe(true);
    expect(down.climbs.some((c) => c.id)).toBe(false);
    expect(down.cobbles[0][0]).toBeCloseTo(0, 0);
    expect(down.cobbles[0][1]).toBeCloseTo(360, 0);
  });

  it('keeps the long climb whole: the Ghisallo is one climb, breather included', () => {
    const road = WORLD.roads.find((r) => r.climb === 'ghisallo')!;
    const leg = new WorldRoute({ node: road.from, road: road.id }, 1).heldLegs[0];
    const named = leg.climbs.filter((c) => c.id === 'ghisallo');
    expect(named).toHaveLength(1);
    expect(named[0].end - named[0].start).toBe(8600);
    expect(named[0].gradient * 100).toBeCloseTo(6.2, 1);
  });

  it('writes its figures as the signs do', () => {
    expect(climbText(MONUMENT_CLIMBS.paterberg)).toEqual({
      length: '360\u00a0m',
      gradient: '12.9',
      steepest: '20',
    });
    expect(climbText(MONUMENT_CLIMBS.ghisallo).length).toBe('8.6\u00a0km');
  });
});
