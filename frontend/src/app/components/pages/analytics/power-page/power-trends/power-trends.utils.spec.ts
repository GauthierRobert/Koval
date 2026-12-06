import { describe, expect, it } from 'vitest';
import { CriticalPowerPoint } from '../../../../../services/performance-analytics.service';
import { cpChange, cpGeometry, durabilityBars, durabilityMonthRows } from './power-trends.utils';

const point = (month: string, cp: number | null, ftp: number | null = 250): CriticalPowerPoint => ({
  month,
  windowStart: `${month}-01`,
  windowEnd: `${month}-28`,
  cp,
  wPrimeKj: cp ? 20 : null,
  best5min: null,
  best10min: null,
  best20min: null,
  ftp,
  rides: cp ? 5 : 0,
});

describe('cpGeometry', () => {
  it('is null without any CP', () => {
    expect(cpGeometry([point('2026-01', null)])).toBeNull();
  });

  it('places one dot per month with a CP and breaks the line on gaps', () => {
    const g = cpGeometry([point('2026-01', 260), point('2026-02', null), point('2026-03', 270)])!;
    expect(g.dots.map((d) => d.month)).toEqual(['2026-01', '2026-03']);
    expect(g.dots[0].left).toBe(3);
    expect(g.dots[1].left).toBe(97);
    expect(g.cpPath.match(/M/g)).toHaveLength(2);
    expect(g.ftpPath.startsWith('M30.0')).toBe(true);
  });
});

describe('cpChange', () => {
  it('compares the first and last months with a CP', () => {
    expect(
      cpChange([point('2026-01', 250), point('2026-02', null), point('2026-03', 275)]),
    ).toEqual({
      watts: 25,
      pct: 10,
    });
  });

  it('needs two months', () => {
    expect(cpChange([point('2026-01', 250)])).toBeNull();
  });
});

describe('durability', () => {
  const levels = [
    { afterKj: 0, best5min: 300, best20min: 250, rides: 10, drop5Pct: null, drop20Pct: null },
    { afterKj: 1000, best5min: 270, best20min: null, rides: 6, drop5Pct: 10, drop20Pct: null },
  ];

  it('scales bars against the fresh best', () => {
    const bars = durabilityBars(levels);
    expect(bars[0].width5).toBe(100);
    expect(bars[1].width5).toBe(90);
    expect(bars[1].width20).toBe(0);
  });

  it('fills every level of a month, missing ones empty', () => {
    const rows = durabilityMonthRows([{ month: '2026-03', levels }]);
    expect(rows[0].cells.map((c) => c.watts)).toEqual([300, 270, null, null]);
    expect(rows[0].cells[1].drop).toBe(10);
  });
});
