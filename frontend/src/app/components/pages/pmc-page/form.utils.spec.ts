import { describe, expect, it } from 'vitest';
import { PmcDataPoint } from '../../../services/metrics.service';
import { RaceGoal } from '../../../services/race-goal.service';
import {
  daysBetween,
  projectGoal,
  splitForecast,
  weeklyFitnessChange,
  weeklyLoad,
  weekVsUsual,
} from './form.utils';
import { formZone, gaugePercent } from '../../../utils/form-zone.util';
import { pmcParams } from '../../../services/metrics.service';

describe('backend forecast', () => {
  it('splits actual and predicted points', () => {
    const points = [
      { date: '2026-12-05', ctl: 50, atl: 60, tsb: -10, dailyTss: 80, predicted: false },
      { date: '2026-12-06', ctl: 51, atl: 58, tsb: -7, dailyTss: 0, predicted: false },
      { date: '2026-12-07', ctl: 52, atl: 61, tsb: -9, dailyTss: 90, predicted: true },
    ];
    const { real, predicted } = splitForecast(points);
    expect(real.map((p) => p.date)).toEqual(['2026-12-05', '2026-12-06']);
    expect(predicted.map((p) => p.date)).toEqual(['2026-12-07']);
  });

  it('sends the sport and forecast only when set', () => {
    expect(pmcParams('a', 'b', {})).toEqual({ from: 'a', to: 'b' });
    expect(pmcParams('a', 'b', { sport: 'ALL', forecastDays: 0 })).toEqual({ from: 'a', to: 'b' });
    expect(pmcParams('a', 'b', { sport: 'SWIMMING', forecastDays: 120 })).toEqual({
      from: 'a',
      to: 'b',
      sport: 'SWIMMING',
      forecastDays: '120',
    });
  });
});

const day = (i: number) => {
  const d = new Date(2026, 11, 4 + i, 12);
  return d.toISOString().slice(0, 10);
};
const pt = (i: number, over: Partial<PmcDataPoint> = {}): PmcDataPoint => ({
  date: day(i),
  ctl: 50 + i,
  atl: 60,
  tsb: 0,
  dailyTss: 100,
  predicted: i > 0,
  ...over,
});

describe('formZone', () => {
  it('maps form to its band', () => {
    expect(formZone(-35)).toBe('overreaching');
    expect(formZone(-12)).toBe('productive');
    expect(formZone(-10)).toBe('neutral');
    expect(formZone(12)).toBe('fresh');
    expect(formZone(30)).toBe('detraining');
  });

  it('keeps the gauge marker inside the track', () => {
    expect(gaugePercent(-200)).toBe(2);
    expect(gaugePercent(200)).toBe(98);
    expect(gaugePercent(-2.5)).toBe(50);
  });
});

describe('weekly series', () => {
  const real = Array.from({ length: 70 }, (_, k) => pt(k - 69));

  it('measures fitness change per week, oldest first', () => {
    const change = weeklyFitnessChange(real, 3);
    expect(change).toEqual([7, 7, 7]);
  });

  it('sums the last weeks then the planned week', () => {
    const load = weeklyLoad(real, [pt(1, { dailyTss: 50 }), pt(2, { dailyTss: 50 })], 2);
    expect(load).toEqual([
      { tss: 700, planned: false },
      { tss: 700, planned: false },
      { tss: 100, planned: true },
    ]);
  });
});

describe('projectGoal', () => {
  const goal = (date: string, priority: 'A' | 'B' = 'A'): RaceGoal =>
    ({
      id: date,
      athleteId: 'a',
      title: 'Race',
      sport: 'CYCLING',
      priority,
      race: { scheduledDate: date },
    }) as RaceGoal;
  const predicted = [pt(1, { tsb: 5 }), pt(2, { tsb: 14 }), pt(3, { tsb: 10 })];

  it('finds the next goal in the projection and its peak', () => {
    const p = projectGoal([goal(day(3)), goal(day(30))], predicted, day(0));
    expect(p?.date).toBe(day(3));
    expect(p?.point.tsb).toBe(10);
    expect(p?.peak?.date).toBe(day(2));
  });

  it('ignores past goals and goals beyond the projection', () => {
    expect(projectGoal([goal(day(-2)), goal(day(30))], predicted, day(0))).toBeNull();
  });

  it('counts days', () => {
    expect(daysBetween(day(0), day(3))).toBe(3);
  });
});

describe('weekVsUsual', () => {
  const weeks = (...tss: number[]) => tss.map((t) => ({ tss: t, planned: false }));

  it('compares the last 7 days with the 4 weeks before them', () => {
    expect(weekVsUsual(weeks(900, 300, 300, 300, 300, 200))).toEqual({
      verdict: 'LIGHT',
      usual: 300,
      pct: 33,
    });
    expect(weekVsUsual(weeks(300, 300, 300, 300, 330))?.verdict).toBe('USUAL');
    expect(weekVsUsual(weeks(300, 300, 300, 300, 420))?.verdict).toBe('HARD');
    expect(weekVsUsual(weeks(300, 300, 300, 300, 480))?.verdict).toBe('VERY_HARD');
  });

  it('ignores planned weeks and says nothing without earlier training', () => {
    expect(
      weekVsUsual([...weeks(300, 300, 300, 300, 300), { tss: 900, planned: true }])?.verdict,
    ).toBe('USUAL');
    expect(weekVsUsual(weeks(0, 0, 0, 0, 200))).toBeNull();
  });
});
