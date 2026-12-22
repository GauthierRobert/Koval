import { afterEach, describe, expect, it } from 'vitest';
import { sportCanvasColor, sportColor } from './sport-color.util';

describe('sport colours', () => {
  afterEach(() => document.documentElement.style.removeProperty('--sport-running'));

  it('gives each sport its own colour, and a neutral one to an unknown sport', () => {
    const sports = ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK', 'GYM'];
    expect(new Set(sports.map(sportColor)).size).toBe(sports.length);
    expect(sportColor('BRICK')).toBe(sportColor('TRIATHLON'));
    expect(sportColor('ROWING')).toBe('var(--text-muted)');
    expect(sportColor(null)).toBe('var(--text-muted)');
  });

  it('reads the value of the current theme for a canvas', () => {
    document.documentElement.style.setProperty('--sport-running', '#123456');
    expect(sportCanvasColor('RUNNING')).toBe('#123456');
  });
});
