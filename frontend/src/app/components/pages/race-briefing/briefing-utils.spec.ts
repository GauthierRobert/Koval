import { describe, expect, it } from 'vitest';
import { BriefingHourly } from '../../../services/race.service';
import {
  daysUntil,
  formatDistance,
  raceHours,
  segmentMarkers,
  weatherKind,
  weatherSummary,
  zoneBar,
} from './briefing-utils';

const hour = (h: number, extra: Partial<BriefingHourly> = {}): BriefingHourly => ({
  time: `2027-02-02T${String(h).padStart(2, '0')}:00`,
  ...extra,
});

describe('briefing utils', () => {
  it('formats distances in m or km', () => {
    expect(formatDistance(750)).toBe('750 m');
    expect(formatDistance(1900)).toBe('1.90 km');
    expect(formatDistance(90000)).toBe('90.0 km');
    expect(formatDistance(undefined)).toBe('—');
  });

  it('keeps race-day hours only', () => {
    const hours = [0, 4, 5, 12, 20, 21].map((h) => hour(h));
    expect(raceHours(hours).map((h) => h.time.slice(11, 13))).toEqual(['05', '12', '20']);
  });

  it('groups WMO codes', () => {
    expect(weatherKind(0)).toBe('clear');
    expect(weatherKind(2)).toBe('partly');
    expect(weatherKind(3)).toBe('cloudy');
    expect(weatherKind(45)).toBe('fog');
    expect(weatherKind(61)).toBe('rain');
    expect(weatherKind(81)).toBe('rain');
    expect(weatherKind(73)).toBe('snow');
    expect(weatherKind(95)).toBe('storm');
  });

  it('summarises the race-day forecast', () => {
    const s = weatherSummary([
      hour(8, { temperatureC: 11, windSpeedKmh: 12, precipitationMm: 0.4 }),
      hour(12, { temperatureC: 18, windSpeedKmh: 25, precipitationMm: 1.1 }),
      hour(16, { temperatureC: 16 }),
    ]);
    expect(s).toEqual({ minTemp: 11, maxTemp: 18, maxWind: 25, totalRain: 1.5 });
    expect(weatherSummary([])).toEqual({
      minTemp: null,
      maxTemp: null,
      maxWind: null,
      totalRain: 0,
    });
  });

  it('places key segments along the course', () => {
    const [m] = segmentMarkers(
      [
        {
          startDistanceM: 45000,
          endDistanceM: 45100,
          gradientPercent: 8,
          elevationGainM: 10,
          label: 'Ramp',
        },
      ],
      90000,
    );
    expect(m.left).toBe(50);
    expect(m.width).toBe(1.5);
    expect(segmentMarkers([], 0)).toEqual([]);
  });

  it('clamps zones to the bar', () => {
    expect(zoneBar({ label: 'Z7', low: 150, high: 999 })).toEqual({ left: 75, width: 25 });
  });

  it('counts days to the race', () => {
    const now = new Date(2027, 0, 30, 18, 0);
    expect(daysUntil('2027-02-02', now)).toBe(3);
    expect(daysUntil('2027-01-30', now)).toBe(0);
    expect(daysUntil(undefined, now)).toBeNull();
  });
});
