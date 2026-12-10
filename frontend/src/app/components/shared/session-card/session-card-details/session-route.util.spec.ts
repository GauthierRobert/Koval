import { describe, expect, it } from 'vitest';
import { sessionRouteView } from './session-route.util';

const point = (distance: number, elevation: number) => ({ lat: 50, lon: 4, distance, elevation });

describe('sessionRouteView', () => {
  it('is null without points', () => {
    expect(sessionRouteView(undefined)).toBeNull();
    expect(sessionRouteView([])).toBeNull();
  });

  it('gives the distance in km and the positive elevation gain', () => {
    const view = sessionRouteView([
      point(0, 100),
      point(1200, 130),
      point(2500, 110),
      point(4250, 125.6),
    ]);
    expect(view?.distanceKm).toBe('4.3');
    expect(view?.elevationGain).toBe(46);
  });

  it('handles a single point', () => {
    expect(sessionRouteView([point(0, 100)])).toMatchObject({
      distanceKm: '0.0',
      elevationGain: 0,
    });
  });
});
