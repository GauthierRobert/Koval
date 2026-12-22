import { afterEach, describe, expect, it } from 'vitest';
import { formatPercent } from './percent.util';

describe('formatPercent', () => {
  const lang = document.documentElement.lang;
  afterEach(() => (document.documentElement.lang = lang));

  it('follows the UI language', () => {
    document.documentElement.lang = 'en';
    expect(formatPercent(2.94, 1)).toBe('2.9%');
    document.documentElement.lang = 'fr';
    expect(formatPercent(2.94, 1)).toBe('2,9\u00a0%');
  });
});
