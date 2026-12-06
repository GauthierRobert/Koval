import { describe, expect, it } from 'vitest';
import { FitRecord } from '../../../../services/metrics.service';
import {
  clampViewWindow,
  detectChannels,
  fullDurationSec,
  nearestRecordIndex,
  pickBucketSec,
  tooltipEdgeShift,
  wheelAction,
  wheelWindow,
} from './fit-timeseries-chart-viewport';

const rec = (timestamp: number, extra: Partial<FitRecord> = {}): FitRecord =>
  ({ timestamp, power: 0, speed: 0, cadence: 0, heartRate: 0, ...extra }) as FitRecord;

const series = (n: number) => Array.from({ length: n }, (_, i) => rec(1000 + i));

describe('fit-timeseries-chart viewport', () => {
  it('fullDurationSec is 0 below two records and the timestamp span otherwise', () => {
    expect(fullDurationSec([rec(1)])).toBe(0);
    expect(fullDurationSec(series(601))).toBe(600);
  });

  it('clampViewWindow snaps to the full range and clamps to the session', () => {
    expect(clampViewWindow(600, -10, 700)).toEqual({ start: null, end: null });
    expect(clampViewWindow(600, 550, 650)).toEqual({ start: 500, end: 600 });
    // Never narrower than the minimum span (5 s here).
    expect(clampViewWindow(600, 100, 101)).toEqual({ start: 100, end: 105 });
  });

  it('nearestRecordIndex picks the closest timestamp', () => {
    const records = [rec(0), rec(10), rec(20)];
    expect(nearestRecordIndex(records, 4)).toBe(0);
    expect(nearestRecordIndex(records, 6)).toBe(1);
    expect(nearestRecordIndex(records, 99)).toBe(2);
  });

  it('wheelAction maps modifiers to zoom or pan', () => {
    const base = { ctrlKey: false, metaKey: false, shiftKey: false, deltaX: 0, deltaY: 10 };
    expect(wheelAction({ ...base, ctrlKey: true })).toBe('zoom');
    expect(wheelAction({ ...base, shiftKey: true })).toBe('pan');
    expect(wheelAction({ ...base, deltaX: 20 })).toBe('pan');
    expect(wheelAction(base)).toBeNull();
  });

  it('wheelWindow zooms in around the cursor', () => {
    const geom = { mL: 0, cW: 100, cursorX: 50 };
    const [start, end] = wheelWindow(
      { shiftKey: false, deltaX: 0, deltaY: -1 },
      'zoom',
      1000,
      0,
      1000,
      geom,
    );
    expect(end - start).toBeCloseTo(820);
    expect((start + end) / 2).toBeCloseTo(500);
  });

  it('tooltipEdgeShift keeps the tooltip inside the stack', () => {
    expect(tooltipEdgeShift(10, 100, 400)).toBe(48);
    expect(tooltipEdgeShift(390, 100, 400)).toBe(-48);
    expect(tooltipEdgeShift(200, 100, 400)).toBe(0);
  });

  it('detectChannels only counts varying elevation', () => {
    const flat = [rec(0, { elevation: 5 }), rec(1, { elevation: 5 })];
    expect(detectChannels(flat).hasElevation).toBe(false);
    const hilly = [rec(0, { elevation: 5, power: 200 }), rec(1, { elevation: 9 })];
    expect(detectChannels(hilly)).toEqual({
      hasPower: true,
      hasSpeed: false,
      hasCadence: false,
      hasElevation: true,
    });
  });

  it('pickBucketSec grows one second per hour, capped at 30', () => {
    expect(pickBucketSec([rec(0)])).toBe(1);
    expect(pickBucketSec([rec(0), rec(3 * 3600)])).toBe(3);
    expect(pickBucketSec([rec(0), rec(100 * 3600)])).toBe(30);
  });
});
