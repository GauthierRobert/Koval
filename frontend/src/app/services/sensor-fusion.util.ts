import { DeviceRole, SensorReading } from '../models/bluetooth-types.model';

export interface LiveMetrics {
  power: number;
  cadence: number;
  /** km/h */
  speed: number;
  heartRate?: number;
  timestamp: Date;
}

export type SensorSource = DeviceRole | 'simulation';
type Field = keyof SensorReading;

/**
 * Which source wins for each metric, best first. A dedicated sensor beats the trainer's own
 * estimate (a crank power meter is more accurate than the trainer's power, a chest strap is the
 * only real HR), and simulated data only shows when nothing real is reporting.
 */
const PRIORITY: Record<Field, readonly SensorSource[]> = {
  power: ['powerMeter', 'trainer', 'simulation'],
  cadence: ['cadence', 'powerMeter', 'trainer', 'simulation'],
  speed: ['trainer', 'cadence', 'simulation'],
  heartRate: ['heartRate', 'trainer', 'simulation'],
};

/** A value older than this is no longer shown (sensor out of range, rider stopped, dropout). */
export const STALE_AFTER_MS = 3000;

interface Stamped {
  value: number;
  at: number;
}

/** Merges readings from every paired sensor into one set of live metrics. */
export class SensorFusion {
  private readonly latest = new Map<string, Stamped>();

  update(source: SensorSource, reading: SensorReading, now: number): void {
    for (const field of Object.keys(PRIORITY) as Field[]) {
      const value = reading[field];
      if (value !== undefined && Number.isFinite(value)) {
        this.latest.set(`${field}:${source}`, { value, at: now });
      }
    }
  }

  /** Forgets everything a source reported (it disconnected or was unpaired). */
  clear(source: SensorSource): void {
    for (const field of Object.keys(PRIORITY)) this.latest.delete(`${field}:${source}`);
  }

  snapshot(now: number): LiveMetrics {
    const heartRate = this.pick('heartRate', now);
    return {
      power: Math.round(this.pick('power', now) ?? 0),
      cadence: Math.round(this.pick('cadence', now) ?? 0),
      speed: Math.round((this.pick('speed', now) ?? 0) * 10) / 10,
      ...(heartRate ? { heartRate: Math.round(heartRate) } : {}),
      timestamp: new Date(now),
    };
  }

  private pick(field: Field, now: number): number | undefined {
    for (const source of PRIORITY[field]) {
      const stamped = this.latest.get(`${field}:${source}`);
      if (stamped && now - stamped.at <= STALE_AFTER_MS) return stamped.value;
    }
    return undefined;
  }
}
