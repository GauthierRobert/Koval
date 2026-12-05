import { describe, expect, it } from 'vitest';
import { SavedSession } from '../../../../services/history.service';
import { buildActivityStats } from './last-activity-card.component';

function session(over: Partial<SavedSession>): SavedSession {
  return {
    id: 's1',
    date: new Date('2026-12-01'),
    title: 'Lunch Run',
    totalDuration: 2820,
    avgPower: 0,
    avgHR: 0,
    avgCadence: 0,
    avgSpeed: 0,
    blockSummaries: [],
    history: [],
    sportType: 'RUNNING',
    syncedToStrava: false,
    syncedToGarmin: false,
    ...over,
  } as SavedSession;
}

describe('buildActivityStats', () => {
  it('shows pace and heart rate for a run', () => {
    const stats = buildActivityStats(session({ totalDistance: 7200, avgHR: 148, tss: 26 }));
    expect(stats.map((s) => s.labelKey)).toEqual([
      'DASHBOARD.STATS_DURATION',
      'DASHBOARD.STATS_DISTANCE',
      'DASHBOARD.STATS_AVG_PACE',
      'DASHBOARD.STATS_AVG_HR',
      'DASHBOARD.STATS_TSS',
    ]);
    expect(stats[2]).toMatchObject({ value: '6:32', unit: '/km' });
  });

  it('uses power for a ride and speed when there is no power', () => {
    const ride = { sportType: 'CYCLING' as const, totalDistance: 36000, totalDuration: 3600 };
    expect(buildActivityStats(session({ ...ride, avgPower: 212.4 }))[2]).toMatchObject({
      value: '212',
      unit: 'W',
    });
    expect(buildActivityStats(session(ride))[2]).toMatchObject({
      labelKey: 'DASHBOARD.STATS_AVG_SPEED',
      value: '36.0',
    });
  });

  it('leaves out metrics the session lacks', () => {
    const stats = buildActivityStats(session({ totalDistance: 0 }));
    expect(stats.map((s) => s.labelKey)).toEqual(['DASHBOARD.STATS_DURATION']);
  });
});
