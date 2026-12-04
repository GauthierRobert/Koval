import { FitRecord } from '../../../../services/metrics.service';
import { normalizedPower } from './decoupling';

/** Summary of a contiguous slice of the session (a selection, a lap, or the whole ride). */
export interface RangeStats {
  startIdx: number;
  endIdx: number;
  startSec: number;
  durationSec: number;
  distanceM: number;
  /** Includes zeros (coasting), like every head unit. */
  avgPower: number | null;
  normalizedPower: number | null;
  maxPower: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** Pedalling cadence (zeros excluded); spm for running. */
  avgCadence: number | null;
  /** m/s, from distance over time. */
  avgSpeed: number | null;
  maxSpeed: number | null;
  elevationGainM: number | null;
}

const ELEVATION_HYSTERESIS_M = 2;

export function computeRangeStats(
  records: FitRecord[],
  from: number,
  to: number,
  sport: string,
): RangeStats | null {
  if (!records.length) return null;
  const a = Math.max(0, Math.min(from, to));
  const b = Math.min(records.length - 1, Math.max(from, to));
  if (b <= a) return null;

  let pSum = 0;
  let pMax = 0;
  let hasPower = false;
  let hSum = 0;
  let hN = 0;
  let hMax = 0;
  let cSum = 0;
  let cN = 0;
  let sMax = 0;
  let gain = 0;
  let anchor: number | null = null;
  const watts: number[] = [];

  for (let i = a; i <= b; i++) {
    const r = records[i];
    pSum += r.power;
    watts.push(r.power);
    if (r.power > 0) hasPower = true;
    if (r.power > pMax) pMax = r.power;
    if (r.heartRate > 0) {
      hSum += r.heartRate;
      hN++;
      if (r.heartRate > hMax) hMax = r.heartRate;
    }
    if (r.cadence > 0) {
      cSum += r.cadence;
      cN++;
    }
    if (r.speed > sMax) sMax = r.speed;
    if (r.elevation != null) {
      if (anchor === null) anchor = r.elevation;
      else if (r.elevation - anchor >= ELEVATION_HYSTERESIS_M) {
        gain += r.elevation - anchor;
        anchor = r.elevation;
      } else if (anchor - r.elevation >= ELEVATION_HYSTERESIS_M) anchor = r.elevation;
    }
  }

  const count = b - a + 1;
  const durationSec = records[b].timestamp - records[a].timestamp;
  const distanceM = Math.max(0, (records[b].distance || 0) - (records[a].distance || 0));
  const cadenceFactor = sport === 'RUNNING' ? 2 : 1;
  return {
    startIdx: a,
    endIdx: b,
    startSec: records[a].timestamp - records[0].timestamp,
    durationSec,
    distanceM,
    avgPower: hasPower ? pSum / count : null,
    normalizedPower: hasPower && count >= 30 ? normalizedPower(watts) : null,
    maxPower: hasPower ? pMax : null,
    avgHr: hN ? hSum / hN : null,
    maxHr: hN ? hMax : null,
    avgCadence: cN ? (cSum / cN) * cadenceFactor : null,
    avgSpeed: distanceM > 0 && durationSec > 0 ? distanceM / durationSec : null,
    maxSpeed: sMax > 0 ? sMax : null,
    elevationGainM: anchor !== null ? Math.round(gain) : null,
  };
}
