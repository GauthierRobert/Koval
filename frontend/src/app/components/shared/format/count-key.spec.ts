import { describe, expect, it } from 'vitest';
import { countKey } from './count-key.pipe';

describe('countKey', () => {
  it('is singular for one, and for none in French only', () => {
    expect(countKey('K', 1, 'en')).toBe('K_ONE');
    expect(countKey('K', 0, 'en')).toBe('K');
    expect(countKey('K', 0, 'fr')).toBe('K_ONE');
    expect(countKey('K', 1, 'fr')).toBe('K_ONE');
    expect(countKey('K', 2, 'fr')).toBe('K');
  });
});
