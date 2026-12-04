import {
  BriefingHourly,
  BriefingKeySegment,
  BriefingZoneRow,
} from '../../../services/race.service';

export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';

export interface WeatherSummary {
  minTemp: number | null;
  maxTemp: number | null;
  maxWind: number | null;
  totalRain: number;
}

export interface SegmentMarker {
  segment: BriefingKeySegment;
  /** Start of the segment along the course, in % of the course length. */
  left: number;
  /** Length of the segment, in % of the course length (never thinner than a visible tick). */
  width: number;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters == null) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(meters >= 10000 ? 1 : 2)} km`;
  return `${Math.round(meters)} m`;
}

export function formatGradient(percent: number | null | undefined): string {
  if (percent == null) return '—';
  return `${percent.toFixed(1)}%`;
}

/** Hourly slots of race day, from early morning to the evening (05h → 20h). */
export function raceHours(hourly: BriefingHourly[] | undefined): BriefingHourly[] {
  if (!hourly?.length) return [];
  return hourly.filter((h) => {
    const hour = Number((h.time ?? '').slice(11, 13));
    return !Number.isNaN(hour) && hour >= 5 && hour <= 20;
  });
}

/** Groups WMO weather codes into the handful of conditions the briefing draws. */
export function weatherKind(code: number | undefined): WeatherKind {
  if (code == null || code === 0) return 'clear';
  if (code <= 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code >= 45 && code <= 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'rain';
}

export function weatherSummary(hours: BriefingHourly[]): WeatherSummary {
  const temps = hours.map((h) => h.temperatureC).filter((t): t is number => t != null);
  const winds = hours.map((h) => h.windSpeedKmh).filter((w): w is number => w != null);
  return {
    minTemp: temps.length ? Math.min(...temps) : null,
    maxTemp: temps.length ? Math.max(...temps) : null,
    maxWind: winds.length ? Math.max(...winds) : null,
    totalRain: hours.reduce((sum, h) => sum + (h.precipitationMm ?? 0), 0),
  };
}

/** Places the key segments of a course along a 0–100% bar. */
export function segmentMarkers(
  segments: BriefingKeySegment[],
  courseLengthM: number,
): SegmentMarker[] {
  if (!courseLengthM) return [];
  const pct = (m: number) => Math.max(0, Math.min(100, (m / courseLengthM) * 100));
  return segments.map((segment) => {
    const left = pct(segment.startDistanceM);
    const end = pct(Math.max(segment.endDistanceM, segment.startDistanceM));
    return { segment, left, width: Math.max(1.5, end - left) };
  });
}

/** Position of a zone on a bar running from 0 to `max` (in % of the reference value). */
export function zoneBar(zone: BriefingZoneRow, max = 200): { left: number; width: number } {
  const lo = Math.max(0, Math.min(zone.low, max));
  const hi = Math.max(lo, Math.min(zone.high, max));
  return { left: (lo / max) * 100, width: ((hi - lo) / max) * 100 };
}

/** Whole days from today (local) to an ISO date, or null without a date. */
export function daysUntil(iso: string | undefined, now = new Date()): number | null {
  if (!iso) return null;
  const target = new Date(iso.slice(0, 10) + 'T00:00:00');
  if (isNaN(target.getTime())) return null;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** Stable id of a gear item, so its checkbox survives a reload. */
export function gearItemId(group: string, item: string): string {
  return `${group}::${item}`;
}
