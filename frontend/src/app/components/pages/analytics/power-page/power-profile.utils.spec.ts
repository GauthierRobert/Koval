import { describe, expect, it } from 'vitest';
import { PowerRecord } from '../../../../services/analytics.service';
import {
  fatigueResistance,
  fitCriticalPower,
  ftpFromTwentyMinutes,
  recordRows,
  shouldSuggestFtp,
} from './power-profile.utils';

const rec = (durationSeconds: number, watts: number, sessionId = 's'): PowerRecord => ({
  durationSeconds,
  watts,
  sessionId,
  sessionTitle: 'Ride',
  date: '2026-11-22',
});

describe('recordRows', () => {
  it('pairs each all-time best with the period best and flags new bests', () => {
    const rows = recordRows(
      [rec(5, 990, 'old'), rec(1200, 307, 'new')],
      [rec(5, 900, 'recent'), rec(1200, 307, 'new')],
    );
    expect(rows.map((r) => [r.label, r.isNew])).toEqual([
      ['5 s', false],
      ['20 min', true],
    ]);
    expect(rows[0].ratio).toBeCloseTo(0.909, 3);
  });

  it('leaves the period empty when it has no effort for a duration', () => {
    expect(recordRows([rec(60, 500)], [])[0]).toMatchObject({
      period: null,
      ratio: null,
      isNew: false,
    });
  });
});

describe('fitCriticalPower', () => {
  it('fits CP and W′ from the 5, 10 and 20 min bests', () => {
    expect(fitCriticalPower([rec(300, 348), rec(600, 320), rec(1200, 307)])).toEqual({
      cp: 293,
      wPrimeKj: 16.2,
    });
  });

  it('needs two points', () => {
    expect(fitCriticalPower([rec(300, 348)])).toBeNull();
  });
});

describe('fatigueResistance', () => {
  it('rates the 60 / 5 min ratio', () => {
    expect(fatigueResistance([rec(300, 348), rec(3600, 276)])).toEqual({
      ratio: 0.79,
      level: 'good',
    });
  });

  it('gives nothing for a flat curve', () => {
    expect(fatigueResistance([rec(300, 250), rec(3600, 230)])).toBeNull();
  });
});

describe('FTP suggestion', () => {
  it('takes 95 % of the 20 min best', () => {
    expect(ftpFromTwentyMinutes([rec(1200, 307)])?.ftp).toBe(292);
  });

  it('suggests only a clear improvement', () => {
    expect(shouldSuggestFtp(292, 280)).toBe(true);
    expect(shouldSuggestFtp(285, 280)).toBe(false);
    expect(shouldSuggestFtp(250, undefined)).toBe(true);
  });
});
