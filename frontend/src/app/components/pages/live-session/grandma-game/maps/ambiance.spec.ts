import { describe, expect, it } from 'vitest';
import { AMBIANCES, resolveAmbiance } from './ambiance';

describe('ambiance', () => {
  it('varies from ride to ride on auto and obeys an explicit choice', () => {
    const seen = new Set(Array.from({ length: 6 }, (_, i) => resolveAmbiance('auto', i)));
    expect(seen.size).toBe(AMBIANCES.length);
    expect(resolveAmbiance('dusk', 3)).toBe('dusk');
  });
});
