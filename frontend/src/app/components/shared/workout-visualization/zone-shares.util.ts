import { intensityToColor } from '../../../services/zone-classification.service';
import { SportType } from '../../../services/zone';

/** Some seconds of a workout, at an intensity that falls in a zone. */
export interface ZonePart {
  zone: string;
  percent: number;
  seconds: number;
}

export interface ZoneShare {
  label: string;
  color: string;
  seconds: number;
  percentage: number;
}

/**
 * Planned time per zone, in zone order. A zone takes the colour of its own blocks (their mean
 * intensity), so it can be found back in the chart, where every bar is coloured by intensity.
 */
export function zoneShares(parts: ZonePart[], sport: SportType): ZoneShare[] {
  const acc = new Map<string, { seconds: number; load: number }>();
  let total = 0;
  for (const p of parts) {
    const cur = acc.get(p.zone) ?? { seconds: 0, load: 0 };
    acc.set(p.zone, {
      seconds: cur.seconds + p.seconds,
      load: cur.load + p.seconds * p.percent,
    });
    total += p.seconds;
  }
  return [...acc.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([label, z]) => ({
      label,
      color: intensityToColor(z.load / z.seconds, sport),
      seconds: z.seconds,
      percentage: Math.round((z.seconds / total) * 100),
    }));
}
