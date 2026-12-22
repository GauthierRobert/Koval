import { FitRecord } from '../../../../services/metrics.service';
import { ZoneDistEntry } from './zones';
import { formatFixed } from '../../../shared/format/format.utils';

/** Whole-session figures derived from the FIT records (the stored session lacks some of them). */
export interface SessionOverview {
  distanceMeters: number;
  elevationGainMeters: number;
  /** Mechanical work in kJ (cycling with power). */
  workKj: number;
  maxPower: number;
  maxHR: number;
  /** m/s */
  maxSpeed: number;
  hasPower: boolean;
  hasHR: boolean;
  hasCadence: boolean;
  hasElevation: boolean;
}

/** Ignore altitude wiggles smaller than this (GPS / barometer noise) when summing climbing. */
const ELEVATION_HYSTERESIS_M = 2;
/** A gap longer than this between two records is a pause, not riding time. */
const MAX_SAMPLE_GAP_S = 5;

export function computeSessionOverview(records: FitRecord[]): SessionOverview {
  let maxPower = 0;
  let maxHR = 0;
  let maxSpeed = 0;
  let work = 0;
  let maxDistance = 0;
  let hasCadence = false;
  let gain = 0;
  let anchor: number | null = null;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.power > maxPower) maxPower = r.power;
    if (r.heartRate > maxHR) maxHR = r.heartRate;
    if (r.speed > maxSpeed) maxSpeed = r.speed;
    if (r.distance > maxDistance) maxDistance = r.distance;
    if (r.cadence > 0) hasCadence = true;
    if (i + 1 < records.length && r.power > 0) {
      const dt = records[i + 1].timestamp - r.timestamp;
      if (dt > 0 && dt <= MAX_SAMPLE_GAP_S) work += r.power * dt;
    }
    if (r.elevation != null) {
      if (anchor === null) {
        anchor = r.elevation;
      } else if (r.elevation - anchor >= ELEVATION_HYSTERESIS_M) {
        gain += r.elevation - anchor;
        anchor = r.elevation;
      } else if (anchor - r.elevation >= ELEVATION_HYSTERESIS_M) {
        anchor = r.elevation;
      }
    }
  }
  const startDistance = records.length ? records[0].distance || 0 : 0;

  return {
    distanceMeters: Math.max(0, maxDistance - startDistance),
    elevationGainMeters: Math.round(gain),
    workKj: Math.round(work / 1000),
    maxPower,
    maxHR,
    maxSpeed,
    hasPower: maxPower > 0,
    hasHR: maxHR > 0,
    hasCadence,
    hasElevation: anchor !== null,
  };
}

// ── Best efforts ───────────────────────────────────────────────────────

export interface BestEffort {
  /** Stable id and i18n suffix, e.g. `5S`, `20MIN`, `1KM`. */
  key: string;
  /** Short window label shown on the card ("5 s", "20 min", "5 km"). */
  label: string;
  /** Watts (power efforts) or seconds for the distance (pace efforts). */
  value: number;
  kind: 'power' | 'pace';
  /** Pace efforts only: seconds per km. */
  paceSecPerKm?: number;
  startIdx: number;
  endIdx: number;
}

const POWER_WINDOWS: { key: string; label: string; seconds: number }[] = [
  { key: '5S', label: '5 s', seconds: 5 },
  { key: '1MIN', label: '1 min', seconds: 60 },
  { key: '5MIN', label: '5 min', seconds: 300 },
  { key: '20MIN', label: '20 min', seconds: 1200 },
  { key: '60MIN', label: '1h', seconds: 3600 },
];

const PACE_DISTANCES: { key: string; label: string; meters: number }[] = [
  { key: '400M', label: '400 m', meters: 400 },
  { key: '1KM', label: '1 km', meters: 1000 },
  { key: '5KM', label: '5 km', meters: 5000 },
  { key: '10KM', label: '10 km', meters: 10000 },
  { key: 'HALF', label: '21.1 km', meters: 21097 },
];

/**
 * Best average power over fixed windows (cycling) or fastest time over fixed distances
 * (running), with the record range of each effort so it can be highlighted on the chart.
 */
export function computeBestEfforts(records: FitRecord[], sportType: string): BestEffort[] {
  if (records.length < 2) return [];
  if (sportType === 'CYCLING') return bestPowerEfforts(records);
  if (sportType === 'RUNNING') return bestPaceEfforts(records);
  return [];
}

function bestPowerEfforts(records: FitRecord[]): BestEffort[] {
  if (!records.some((r) => r.power > 0)) return [];
  const n = records.length;
  // energy[k] = Σ power·dt over records [0, k) — the average over [i, j) is a difference.
  const energy = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const dt = Math.max(0, records[k].timestamp - records[k - 1].timestamp);
    energy[k] = energy[k - 1] + records[k - 1].power * Math.min(dt, MAX_SAMPLE_GAP_S);
  }
  const duration = records[n - 1].timestamp - records[0].timestamp;
  const out: BestEffort[] = [];
  for (const w of POWER_WINDOWS) {
    if (duration < w.seconds) break;
    let best = -1;
    let bestI = 0;
    let bestJ = 0;
    let i = 0;
    for (let j = 1; j < n; j++) {
      while (i + 1 < j && records[j].timestamp - records[i + 1].timestamp >= w.seconds) i++;
      const span = records[j].timestamp - records[i].timestamp;
      if (span < w.seconds) continue;
      const avg = (energy[j] - energy[i]) / span;
      if (avg > best) {
        best = avg;
        bestI = i;
        bestJ = j;
      }
    }
    if (best > 0) {
      out.push({
        key: w.key,
        label: w.label,
        value: Math.round(best),
        kind: 'power',
        startIdx: bestI,
        endIdx: bestJ,
      });
    }
  }
  return out;
}

function bestPaceEfforts(records: FitRecord[]): BestEffort[] {
  const n = records.length;
  const total = (records[n - 1].distance || 0) - (records[0].distance || 0);
  const out: BestEffort[] = [];
  for (const d of PACE_DISTANCES) {
    if (total < d.meters) break;
    let best = Infinity;
    let bestI = 0;
    let bestJ = 0;
    let i = 0;
    for (let j = 1; j < n; j++) {
      while (i + 1 < j && records[j].distance - records[i + 1].distance >= d.meters) i++;
      const covered = records[j].distance - records[i].distance;
      if (covered < d.meters) continue;
      // Scale to the exact distance so a slightly longer window isn't penalised.
      const time = ((records[j].timestamp - records[i].timestamp) * d.meters) / covered;
      if (time > 0 && time < best) {
        best = time;
        bestI = i;
        bestJ = j;
      }
    }
    if (Number.isFinite(best)) {
      out.push({
        key: d.key,
        label: d.label,
        value: Math.round(best),
        kind: 'pace',
        paceSecPerKm: (best / d.meters) * 1000,
        startIdx: bestI,
        endIdx: bestJ,
      });
    }
  }
  return out;
}

// ── Intensity profile ──────────────────────────────────────────────────

export type IntensityModel = 'endurance' | 'polarized' | 'pyramidal' | 'threshold' | 'high';

export interface IntensityProfile {
  lowPct: number;
  moderatePct: number;
  highPct: number;
  model: IntensityModel;
}

/**
 * Collapses the zone distribution into the classic three intensity domains:
 * low (first two zones, plus walking), moderate (third zone) and high (fourth zone and above),
 * then names the resulting distribution.
 */
export function computeIntensityProfile(
  zones: ZoneDistEntry[],
  walkingLabel: string,
): IntensityProfile | null {
  let low = 0;
  let moderate = 0;
  let high = 0;
  let zoneIdx = 0;
  for (const z of zones) {
    if (z.label === walkingLabel) {
      low += z.seconds;
      continue;
    }
    if (zoneIdx <= 1) low += z.seconds;
    else if (zoneIdx === 2) moderate += z.seconds;
    else high += z.seconds;
    zoneIdx++;
  }
  const total = low + moderate + high;
  if (total <= 0) return null;
  const lowPct = Math.round((low / total) * 100);
  const highPct = Math.round((high / total) * 100);
  const moderatePct = Math.max(0, 100 - lowPct - highPct);
  return { lowPct, moderatePct, highPct, model: classifyIntensity(lowPct, moderatePct, highPct) };
}

function classifyIntensity(low: number, moderate: number, high: number): IntensityModel {
  if (low >= 85) return 'endurance';
  if (high >= moderate && high >= low) return 'high';
  if (moderate >= low) return 'threshold';
  if (high > moderate && high >= 10) return 'polarized';
  return 'pyramidal';
}

// ── Load & intensity labels ────────────────────────────────────────────

export type LoadLevel = 'light' | 'moderate' | 'hard' | 'extreme';

/** TrainingPeaks-style reading of a single session's TSS. */
export function loadLevel(tss: number | null): LoadLevel | null {
  if (tss == null || tss <= 0) return null;
  if (tss < 50) return 'light';
  if (tss < 100) return 'moderate';
  if (tss < 200) return 'hard';
  return 'extreme';
}

export type IntensityBand = 'recovery' | 'endurance' | 'tempo' | 'threshold' | 'above';

export function intensityBand(intensityFactor: number | null): IntensityBand | null {
  if (intensityFactor == null || intensityFactor <= 0) return null;
  if (intensityFactor < 0.6) return 'recovery';
  if (intensityFactor < 0.76) return 'endurance';
  if (intensityFactor < 0.88) return 'tempo';
  if (intensityFactor < 1.02) return 'threshold';
  return 'above';
}

// ── Formatting ─────────────────────────────────────────────────────────

export function formatPace(secPerKm: number): string {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '—';
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
}

export function formatClock(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? h + ':' : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

export function formatKm(meters: number): string {
  if (meters <= 0) return '—';
  return meters >= 10000 ? formatFixed(meters / 1000, 1) : formatFixed(meters / 1000, 2);
}
