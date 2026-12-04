import FitParser from 'fit-file-parser';
import { describe, expect, it } from 'vitest';
import { FitExportService } from './fit-export.service';
import { SessionSummary } from './workout-session.util';

interface ParsedFit {
  sessions?: Record<string, unknown>[];
  laps?: Record<string, unknown>[];
  records?: Record<string, unknown>[];
}

function parse(buffer: ArrayBuffer): Promise<ParsedFit> {
  const parser = new FitParser({ force: false, speedUnit: 'm/s', lengthUnit: 'm', mode: 'list' });
  return new Promise((resolve, reject) =>
    parser.parse(buffer, (err: unknown, data: unknown) =>
      err ? reject(err) : resolve(data as ParsedFit),
    ),
  );
}

function liveSummary(): SessionSummary {
  const start = Date.UTC(2026, 5, 1, 10, 0, 0);
  // 4 seconds ridden, then a 60 s pause, then 2 more seconds.
  const times = [1, 2, 3, 4, 65, 66].map((s) => new Date(start + s * 1000));
  return {
    title: 'Live ride',
    totalDuration: 6,
    avgPower: 200,
    avgHR: 140,
    avgCadence: 90,
    avgSpeed: 10,
    sportType: 'CYCLING',
    blockSummaries: [
      {
        label: 'A',
        type: 'STEADY',
        durationSeconds: 4,
        targetPower: 200,
        actualPower: 190,
        actualCadence: 90,
        actualHR: 138,
        distanceMeters: 40,
      },
      {
        label: 'B',
        type: 'STEADY',
        durationSeconds: 2,
        targetPower: 220,
        actualPower: 220,
        actualCadence: 90,
        actualHR: 144,
        distanceMeters: 20,
      },
    ],
    history: times.map((timestamp) => ({
      power: 200,
      cadence: 90,
      speed: 36,
      heartRate: 140,
      timestamp,
    })),
    completedAt: times[5],
  };
}

describe('FitExportService.buildFit', () => {
  it('writes a parsable activity with correct units, timestamps and laps', async () => {
    const fit = await parse(new FitExportService().buildFit(liveSummary(), new Date()));

    expect(fit.records).toHaveLength(6);
    const r0 = fit.records![0];
    expect(r0['power']).toBe(200);
    expect(r0['heart_rate']).toBe(140);
    expect(r0['cadence']).toBe(90);
    expect(r0['speed']).toBeCloseTo(10, 3); // 36 km/h stored as m/s
    expect(fit.records![5]['distance']).toBeCloseTo(60, 1);
    expect(new Date(fit.records![4]['timestamp'] as string).toISOString()).toBe(
      '2026-06-01T10:01:05.000Z',
    );

    const session = fit.sessions![0];
    expect(session['sport']).toBe('cycling');
    expect(session['avg_power']).toBe(200);
    expect(session['avg_heart_rate']).toBe(140);
    expect(session['avg_cadence']).toBe(90);
    expect(session['total_timer_time']).toBe(6);
    expect(session['total_elapsed_time']).toBe(66); // includes the pause
    expect(session['total_distance']).toBeCloseTo(60, 1);

    expect(fit.laps).toHaveLength(2);
    expect(fit.laps!.map((l) => l['avg_power'])).toEqual([190, 220]);
    expect(fit.laps!.map((l) => l['total_timer_time'])).toEqual([4, 2]);
    expect(fit.laps!.map((l) => l['sport'])).toEqual(['cycling', 'cycling']);
    expect(fit.laps![1]['total_distance']).toBeCloseTo(20, 1);
  });

  it('still writes a session for summaries without samples', async () => {
    const summary = { ...liveSummary(), history: [], sportType: 'RUNNING' as const, avgSpeed: 3 };
    const fit = await parse(
      new FitExportService().buildFit(summary, new Date(Date.UTC(2026, 5, 1, 11))),
    );
    const session = fit.sessions![0];
    expect(session['sport']).toBe('running');
    expect(session['total_distance']).toBeCloseTo(18, 1);
    expect(session['avg_power']).toBeUndefined();
  });
});
