import { FitRecord } from '../../../../services/metrics.service';

/** Time spent in one zone of the session. */
export interface ZoneDistEntry {
  label: string;
  description: string;
  color: string;
  seconds: number;
  percentage: number;
}

/** Time-weighted averages over the samples of the selected zones. */
export interface ZoneAverages {
  zoneLabels: string[];
  durationSec: number;
  avgPower: number;
  avgHR: number;
  avgCadence: number;
  avgSpeedKmh: number;
  distanceMeters: number;
}

/** Zone label + colour of one record; walking is reported as its own pseudo-zone. */
export interface RecordZone {
  /** Index into the zone list, or -1 for walking. */
  index: number;
  label: string;
  color: string;
}

export interface ZoneMeta {
  label: string;
  description: string;
  color: string;
}

/** Seconds a record stands for: the gap to the next one, capped so pauses don't count. */
function recordSeconds(records: FitRecord[], i: number): number {
  return i + 1 < records.length ? Math.min(records[i + 1].timestamp - records[i].timestamp, 30) : 1;
}

/**
 * Time in each zone. Non-cycling records without speed (stopped) are skipped; walking time,
 * when present, is listed first.
 */
export function computeZoneDistribution(
  records: FitRecord[],
  sport: string,
  zones: ZoneMeta[],
  walking: ZoneMeta,
  classify: (r: FitRecord) => number,
): ZoneDistEntry[] {
  const zoneSeconds = new Array<number>(zones.length).fill(0);
  let walkingSeconds = 0;
  let total = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (sport !== 'CYCLING' && r.speed <= 0) continue;
    const dt = recordSeconds(records, i);
    if (dt <= 0) continue;
    const zi = classify(r);
    if (zi < 0) walkingSeconds += dt;
    else zoneSeconds[zi] += dt;
    total += dt;
  }
  if (total === 0) return [];

  const result: ZoneDistEntry[] = zones.map((z, i) => ({
    ...z,
    seconds: Math.round(zoneSeconds[i]),
    percentage: Math.round((zoneSeconds[i] / total) * 100),
  }));
  if (walkingSeconds > 0) {
    result.unshift({
      ...walking,
      seconds: Math.round(walkingSeconds),
      percentage: Math.round((walkingSeconds / total) * 100),
    });
  }
  return result;
}

/** Time-weighted averages over the records whose zone label is in {@link labels}. */
export function computeZoneAverages(
  records: FitRecord[],
  labels: Set<string>,
  labelOf: (r: FitRecord) => string,
): ZoneAverages | null {
  let durSec = 0;
  const sum = { power: 0, hr: 0, cad: 0, speed: 0 };
  const n = { power: 0, hr: 0, cad: 0, speed: 0 };
  let dist = 0;
  const add = (key: keyof typeof sum, v: number, dt: number) => {
    if (v > 0) {
      sum[key] += v * dt;
      n[key] += dt;
    }
  };

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!labels.has(labelOf(r))) continue;
    const dt = recordSeconds(records, i);
    if (dt <= 0) continue;
    durSec += dt;
    add('power', r.power, dt);
    add('hr', r.heartRate, dt);
    add('cad', r.cadence, dt);
    add('speed', r.speed, dt);
    if (r.speed > 0) dist += r.speed * dt;
  }
  if (durSec <= 0) return null;
  const avg = (key: keyof typeof sum) => (n[key] > 0 ? sum[key] / n[key] : 0);
  return {
    zoneLabels: Array.from(labels),
    durationSec: durSec,
    avgPower: avg('power'),
    avgHR: avg('hr'),
    avgCadence: avg('cad'),
    avgSpeedKmh: avg('speed') * 3.6,
    distanceMeters: dist,
  };
}
