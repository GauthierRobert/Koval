import { describe, expect, it } from 'vitest';
import { photoFacts } from './photo';

describe('photoFacts', () => {
  it('writes a short ride in minutes and seconds', () => {
    const ride = { distanceKm: 12.34, rideSeconds: 1503.6, climbed: 87.4 };
    expect(photoFacts(ride, { lang: 'en', climbed: 'm climbed' })).toEqual([
      '12.3 km',
      '25:03',
      '87 m climbed',
    ]);
  });

  it('writes the hours of a long ride, and the numbers the French way', () => {
    const ride = { distanceKm: 301.25, rideSeconds: 36511, climbed: 2412 };
    expect(photoFacts(ride, { lang: 'fr', climbed: 'm de dénivelé' })).toEqual([
      '301,3 km',
      '10:08:31',
      '2412 m de dénivelé',
    ]);
  });
});
