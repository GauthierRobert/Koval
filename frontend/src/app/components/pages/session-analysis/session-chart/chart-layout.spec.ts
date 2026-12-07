import { describe, expect, it } from 'vitest';
import { pinnedHeight, primaryLane } from './chart-layout';

describe('primaryLane', () => {
  it('pins power when it is shown', () => {
    expect(primaryLane(['hr', 'power', 'speed'])).toBe('power');
  });

  it('falls back to speed / pace without power', () => {
    expect(primaryLane(['hr', 'speed', 'elevation'])).toBe('speed');
  });

  it('pins nothing when neither is shown', () => {
    expect(primaryLane(['hr', 'cadence'])).toBeNull();
  });
});

describe('pinnedHeight', () => {
  it('is shorter on narrow charts', () => {
    expect(pinnedHeight(true)).toBeLessThan(pinnedHeight(false));
  });
});
