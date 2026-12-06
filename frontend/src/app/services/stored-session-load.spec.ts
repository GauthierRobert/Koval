import { describe, expect, it } from 'vitest';
import { storedSessionLoad } from './training-math.util';

describe('storedSessionLoad', () => {
  it('returns the backend TSS, IF and source', () => {
    expect(storedSessionLoad({ tss: 84.6, intensityFactor: 0.92, tssSource: 'POWER' })).toEqual({
      tss: 85,
      intensityFactor: 0.92,
      source: 'POWER',
    });
  });

  it('never estimates on the client when the backend has no TSS', () => {
    expect(storedSessionLoad({ intensityFactor: 0.8 })).toEqual({
      tss: null,
      intensityFactor: null,
      source: null,
    });
    expect(storedSessionLoad({ tss: 0 }).tss).toBeNull();
  });

  it('reads RPE from the legacy flag when the source is missing', () => {
    expect(storedSessionLoad({ tss: 50, tssFromRpe: true }).source).toBe('RPE');
    expect(storedSessionLoad({ tss: 50 }).source).toBeNull();
  });

  it('keeps heart-rate estimates distinguishable', () => {
    expect(storedSessionLoad({ tss: 72, intensityFactor: 0.85, tssSource: 'TRIMP' }).source).toBe(
      'TRIMP',
    );
  });
});
