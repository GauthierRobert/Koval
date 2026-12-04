import { PacingSegment } from '../../../../../services/pacing.service';
import {
  formatPace,
  parsePaceSeconds,
  TerrainKind,
  TerrainSection,
} from '../../pacing-terrain-sections';

export type ProfileMetric = 'power' | 'speed' | 'pace';

/** Drawing space of the profile SVG (stretched to the card with preserveAspectRatio="none"). */
export const VIEW_W = 1000;
export const VIEW_H = 240;
const ELEV_TOP = 90;
const METRIC_TOP = 12;
const METRIC_BOTTOM = 150;

export interface ProfileSectionShape {
  kind: TerrainKind;
  area: string;
  outline: string;
}

export interface ProfileGeometry {
  sections: ProfileSectionShape[];
  metricRaw: string;
  metricStep: string;
  /** Axis labels at the top and bottom of the metric band (top in % of the plot). */
  yLabels: { text: string; top: number }[];
  /** Altitude range, shown in a corner of the plot. */
  elevRange: string;
  kmTicks: { label: string; left: number }[];
  feeds: { left: number; distanceKm: string }[];
}

/** Value plotted for a segment; higher is always drawn higher (pace is drawn as speed). */
export function metricValue(seg: PacingSegment, metric: ProfileMetric): number | null {
  if (metric === 'power') return seg.targetPower ?? null;
  if (metric === 'pace') {
    const pace = parsePaceSeconds(seg.targetPace);
    return pace ? 3600 / pace : null;
  }
  if (seg.estimatedSpeedKmh) return seg.estimatedSpeedKmh;
  const t = seg.estimatedSegmentTime;
  return t > 0 ? ((seg.endDistance - seg.startDistance) / t) * 3.6 : null;
}

export function sectionMetricValue(s: TerrainSection, metric: ProfileMetric): number | null {
  if (metric === 'power') return s.targetPower ?? null;
  if (metric === 'pace') return s.paceSecPerKm ? 3600 / s.paceSecPerKm : null;
  return s.meanSpeedKmh || null;
}

export function formatMetric(value: number, metric: ProfileMetric): string {
  if (metric === 'power') return `${Math.round(value)} W`;
  if (metric === 'pace') return `${formatPace(3600 / value)} /km`;
  return `${value.toFixed(1)} km/h`;
}

export function buildProfileGeometry(
  segments: PacingSegment[],
  sections: TerrainSection[],
  metric: ProfileMetric,
): ProfileGeometry | null {
  if (!segments.length) return null;
  const total = segments[segments.length - 1].endDistance;
  const x = (d: number) => (d / total) * VIEW_W;

  const elevations = segments.map((s) => s.elevation);
  const elevMin = Math.floor(Math.min(...elevations) / 50) * 50;
  const elevMax = Math.max(Math.ceil(Math.max(...elevations) / 50) * 50, elevMin + 100);
  const yElev = (e: number) => VIEW_H - ((e - elevMin) / (elevMax - elevMin)) * (VIEW_H - ELEV_TOP);

  const values = segments.map((s) => metricValue(s, metric));
  const present = values.filter((v): v is number => v != null);
  const vMin = present.length ? Math.min(...present) : 0;
  const vMax = present.length ? Math.max(...present) : 1;
  const pad = Math.max((vMax - vMin) * 0.08, 1);
  const lo = vMin - pad;
  const hi = vMax + pad;
  const yMetric = (v: number) =>
    METRIC_BOTTOM - ((v - lo) / (hi - lo)) * (METRIC_BOTTOM - METRIC_TOP);

  const shapes = sections.map((section) => {
    let outline = '';
    for (let i = section.segmentStart; i <= section.segmentEnd; i++) {
      const s = segments[i];
      outline += `${outline ? 'L' : 'M'}${x(s.startDistance).toFixed(1)},${yElev(s.elevation).toFixed(1)}`;
    }
    const last = segments[section.segmentEnd];
    const endElev = segments[section.segmentEnd + 1]?.elevation ?? last.elevation;
    const xEnd = x(last.endDistance).toFixed(1);
    const xStart = x(segments[section.segmentStart].startDistance).toFixed(1);
    outline += `L${xEnd},${yElev(endElev).toFixed(1)}`;
    return {
      kind: section.kind,
      outline,
      area: `${outline}L${xEnd},${VIEW_H}L${xStart},${VIEW_H}Z`,
    };
  });

  let metricRaw = '';
  segments.forEach((s, i) => {
    const v = values[i];
    if (v == null) return;
    const mid = x((s.startDistance + s.endDistance) / 2).toFixed(1);
    metricRaw += `${metricRaw ? 'L' : 'M'}${mid},${yMetric(v).toFixed(1)}`;
  });

  let metricStep = '';
  sections.forEach((s) => {
    const v = sectionMetricValue(s, metric);
    if (v == null) return;
    const y = yMetric(v).toFixed(1);
    metricStep += `${metricStep ? 'L' : 'M'}${x(s.startDistance).toFixed(1)},${y}L${x(s.endDistance).toFixed(1)},${y}`;
  });

  return {
    sections: shapes,
    metricRaw,
    metricStep,
    yLabels: [
      ...(present.length
        ? [
            { text: formatMetric(hi, metric), top: (METRIC_TOP / VIEW_H) * 100 },
            { text: formatMetric(lo, metric), top: (METRIC_BOTTOM / VIEW_H) * 100 },
          ]
        : []),
    ],
    elevRange: `${elevMin}–${elevMax} m`,
    kmTicks: kmTicks(total),
    feeds: segments
      .filter((s) => s.nutritionSuggestion)
      .map((s) => ({
        left: (s.startDistance / total) * 100,
        distanceKm: (s.startDistance / 1000).toFixed(1),
      })),
  };
}

/** Index of the segment under a horizontal position (0–1 of the course). */
export function segmentIndexAt(segments: PacingSegment[], fraction: number): number {
  if (!segments.length) return -1;
  const d = Math.min(Math.max(fraction, 0), 1) * segments[segments.length - 1].endDistance;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].endDistance <= d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function kmTicks(totalM: number): { label: string; left: number }[] {
  const km = totalM / 1000;
  const step = [0.5, 1, 2, 5, 10, 20, 25, 50].find((s) => km / s <= 10) ?? 100;
  const ticks: { label: string; left: number }[] = [];
  for (let t = 0; t <= km + 1e-9; t += step) {
    ticks.push({ label: `${Number(t.toFixed(1))} km`, left: (t / km) * 100 });
  }
  return ticks;
}
