import { formatSigned } from './format.utils';

describe('formatSigned', () => {
  it('writes the sign, with the real minus', () => {
    expect(formatSigned(3)).toBe('+3');
    expect(formatSigned(-2.5, 1)).toBe('\u22122.5');
    expect(formatSigned(0)).toBe('0');
  });

  it('takes the sign of the rounded value', () => {
    expect(formatSigned(-0.4)).toBe('0');
    expect(formatSigned(0.04, 1)).toBe('0.0');
  });

  it('shows a dash when nothing is known', () => {
    expect(formatSigned(null)).toBe('\u2014');
    expect(formatSigned(undefined, 1)).toBe('\u2014');
  });
});
