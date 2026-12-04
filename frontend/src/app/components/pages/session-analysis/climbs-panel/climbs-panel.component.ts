import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FitRecord } from '../../../../services/metrics.service';
import { formatTimeHMS } from '../../../shared/format/format.utils';

export interface DetectedClimb {
  index: number;
  startSecond: number;
  durationSeconds: number;
  distanceMeters: number;
  elevationGain: number;
  avgGrade: number;
  vam: number;
  avgPower: number | null;
  avgHr: number | null;
  category: 'HC' | '1' | '2' | '3' | '4';
  /** Record indexes bounding the climb — used to highlight it on the time-series chart. */
  startIdx: number;
  endIdx: number;
}

/** SVG paths of the elevation profile (viewBox 0 0 1000 PROFILE_H) with each climb's area. */
export interface ElevationProfile {
  line: string;
  area: string;
  climbAreas: { index: number; d: string; labelX: number; labelY: number }[];
  minElev: number;
  maxElev: number;
  totalKm: number;
}

export const PROFILE_H = 120;
const PROFILE_POINTS = 400;

const MIN_DURATION_S = 120;
const MIN_GAIN_M = 30;
const MIN_AVG_GRADE = 0.03; // 3%
const SMOOTH_WINDOW = 15; // seconds, for elevation noise
const DESCENT_END_M = -5; // end climb when sustained downtrend

@Component({
  selector: 'app-climbs-panel',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './climbs-panel.component.html',
  styleUrl: './climbs-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClimbsPanelComponent {
  @Input({ required: true }) records: FitRecord[] = [];
  @Input({ required: true }) sportType = '';

  /** Emits the climb the athlete clicked so the parent can highlight it on the chart. */
  @Output() climbSelected = new EventEmitter<DetectedClimb>();

  /** Index of the climb under the pointer — mirrored between the table and the profile. */
  hoveredClimb: number | null = null;

  private cacheKey: [FitRecord[], string] | null = null;
  private cached: DetectedClimb[] | null = null;
  private cachedProfile: ElevationProfile | null = null;

  /** Memoised on (records, sport) — the template reads it on every change detection. */
  get climbs(): DetectedClimb[] | null {
    this.refresh();
    return this.cached;
  }

  get profile(): ElevationProfile | null {
    this.refresh();
    return this.cachedProfile;
  }

  private refresh(): void {
    if (this.cacheKey && this.cacheKey[0] === this.records && this.cacheKey[1] === this.sportType)
      return;
    this.cacheKey = [this.records, this.sportType];
    this.cached = detectClimbs(this.records, this.sportType);
    this.cachedProfile = this.cached?.length
      ? buildElevationProfile(this.records, this.cached)
      : null;
  }

  formatDuration(seconds: number): string {
    return formatTimeHMS(seconds);
  }

  formatDistance(m: number): string {
    if (m >= 1000) return (m / 1000).toFixed(2) + ' km';
    return Math.round(m) + ' m';
  }
}

export function detectClimbs(records: FitRecord[], sportType: string): DetectedClimb[] | null {
  if (!records || records.length < MIN_DURATION_S) return null;
  if (!records.some((r) => r.elevation != null)) return null;
  if (sportType === 'SWIMMING') return null;

  const recs = records;
  const t0 = recs[0].timestamp;

  // Smooth elevation with a simple centered moving average to suppress GPS jitter
  const elev: number[] = new Array(recs.length);
  for (let i = 0; i < recs.length; i++) {
    const lo = Math.max(0, i - SMOOTH_WINDOW);
    const hi = Math.min(recs.length - 1, i + SMOOTH_WINDOW);
    let sum = 0,
      count = 0;
    for (let j = lo; j <= hi; j++) {
      const e = recs[j].elevation;
      if (e != null) {
        sum += e;
        count++;
      }
    }
    elev[i] = count > 0 ? sum / count : 0;
  }

  type Span = { startIdx: number; endIdx: number };
  const spans: Span[] = [];
  let inClimb = false;
  let startIdx = 0;
  let peakElev = 0;

  for (let i = 1; i < recs.length; i++) {
    const delta = elev[i] - elev[i - 1];
    if (!inClimb) {
      if (delta > 0) {
        inClimb = true;
        startIdx = i - 1;
        peakElev = elev[i];
      }
    } else {
      if (elev[i] > peakElev) peakElev = elev[i];
      // End when we've descended significantly from the peak
      if (elev[i] < peakElev + DESCENT_END_M) {
        spans.push({ startIdx, endIdx: i });
        inClimb = false;
      }
    }
  }
  if (inClimb) spans.push({ startIdx, endIdx: recs.length - 1 });

  const climbs: DetectedClimb[] = [];
  for (const span of spans) {
    const slice = recs.slice(span.startIdx, span.endIdx + 1);
    if (slice.length < MIN_DURATION_S) continue;

    const elevStart = elev[span.startIdx];
    const elevEnd = elev[span.endIdx];
    const gain = elevEnd - elevStart;
    if (gain < MIN_GAIN_M) continue;

    const distance = (slice[slice.length - 1].distance || 0) - (slice[0].distance || 0);
    if (distance <= 0) continue;

    const avgGrade = gain / distance;
    if (avgGrade < MIN_AVG_GRADE) continue;

    const duration = slice[slice.length - 1].timestamp - slice[0].timestamp + 1;
    const vam = (gain / duration) * 3600;

    let sumP = 0,
      pCount = 0,
      sumHr = 0,
      hrCount = 0;
    for (const r of slice) {
      if (r.power > 0) {
        sumP += r.power;
        pCount++;
      }
      if (r.heartRate > 0) {
        sumHr += r.heartRate;
        hrCount++;
      }
    }

    climbs.push({
      index: climbs.length + 1,
      startSecond: slice[0].timestamp - t0,
      durationSeconds: Math.round(duration),
      distanceMeters: Math.round(distance),
      elevationGain: Math.round(gain),
      avgGrade: Math.round(avgGrade * 1000) / 10, // percent with 1 decimal
      vam: Math.round(vam),
      startIdx: span.startIdx,
      endIdx: span.endIdx,
      avgPower: pCount > 0 ? Math.round(sumP / pCount) : null,
      avgHr: hrCount > 0 ? Math.round(sumHr / hrCount) : null,
      category: categorize(gain, distance, avgGrade),
    });
  }
  return climbs;
}

/**
 * Approximate UCI-style climb categorization based on grade × length (FIETS-like).
 * Heuristic — for short climbs we lean on grade; for long ones we lean on gain.
 */
function categorize(
  gainM: number,
  distanceM: number,
  _gradePct: number,
): DetectedClimb['category'] {
  const score = (gainM * gainM) / (distanceM / 10);
  if (score >= 80 || gainM >= 800) return 'HC';
  if (score >= 40 || gainM >= 500) return '1';
  if (score >= 20 || gainM >= 300) return '2';
  if (score >= 8 || gainM >= 150) return '3';
  return '4';
}

/** Elevation against distance, downsampled, with the climb spans cut out as their own areas. */
export function buildElevationProfile(
  records: FitRecord[],
  climbs: DetectedClimb[],
): ElevationProfile | null {
  const pts: { idx: number; d: number; e: number }[] = [];
  const step = Math.max(1, Math.floor(records.length / PROFILE_POINTS));
  const d0 = records[0]?.distance || 0;
  for (let i = 0; i < records.length; i += step) {
    const e = records[i].elevation;
    if (e != null) pts.push({ idx: i, d: (records[i].distance || 0) - d0, e });
  }
  if (pts.length < 2) return null;
  const maxD = pts[pts.length - 1].d || 1;
  let minE = Infinity;
  let maxE = -Infinity;
  for (const p of pts) {
    minE = Math.min(minE, p.e);
    maxE = Math.max(maxE, p.e);
  }
  const range = Math.max(20, maxE - minE);
  const x = (d: number) => (d / maxD) * 1000;
  const y = (e: number) => PROFILE_H - 6 - ((e - minE) / range) * (PROFILE_H - 22);
  const toLine = (list: typeof pts) =>
    list.map((p, k) => `${k ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.e).toFixed(1)}`).join(' ');
  const toArea = (list: typeof pts) =>
    `${toLine(list)} L${x(list[list.length - 1].d).toFixed(1)},${PROFILE_H} L${x(list[0].d).toFixed(1)},${PROFILE_H} Z`;

  const climbAreas = climbs
    .map((c) => {
      const span = pts.filter((p) => p.idx >= c.startIdx && p.idx <= c.endIdx);
      if (span.length < 2) return null;
      const top = span.reduce((a, p) => (p.e > a.e ? p : a));
      return {
        index: c.index,
        d: toArea(span),
        labelX: x(top.d),
        labelY: Math.max(10, y(top.e) - 6),
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);

  return {
    line: toLine(pts),
    area: toArea(pts),
    climbAreas,
    minElev: Math.round(minE),
    maxElev: Math.round(maxE),
    totalKm: maxD / 1000,
  };
}
