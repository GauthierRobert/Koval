import { describe, expect, it } from 'vitest';
import { loadedShare, LOADING_STEPS } from './loading-steps';

describe('loading steps', () => {
  it('fills the bar from end to end, each step where the last one stopped', () => {
    expect(loadedShare(LOADING_STEPS[0], 0)).toBe(0);
    for (let i = 1; i < LOADING_STEPS.length; i++)
      expect(loadedShare(LOADING_STEPS[i], 0)).toBe(loadedShare(LOADING_STEPS[i - 1], 1));
    expect(loadedShare(LOADING_STEPS.at(-1)!, 1)).toBe(1);
  });

  it('keeps to its step whatever the engine says', () => {
    expect(loadedShare('world', 7)).toBe(loadedShare('world', 1));
    expect(loadedShare('world', -1)).toBe(loadedShare('world', 0));
  });
});
