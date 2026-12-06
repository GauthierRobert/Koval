import {
  IntensityModel,
  IntensityZones,
} from '../../../../../services/performance-analytics.service';

/** Shares of time in the three zones, in % (rounded so they add up to 100). */
export interface ZoneShares {
  z1: number;
  z2: number;
  z3: number;
}

export interface WeekColumn {
  weekStart: string;
  label: string;
  shares: ZoneShares;
  hours: number;
  model: IntensityModel | null;
  title: string;
}

export function totalSeconds(z: IntensityZones): number {
  return z.z1Seconds + z.z2Seconds + z.z3Seconds;
}

/** Zone shares in whole %, the largest remainder rounded up so the three always sum to 100. */
export function zoneShares(z: IntensityZones): ZoneShares {
  const total = totalSeconds(z);
  if (total === 0) return { z1: 0, z2: 0, z3: 0 };
  const raw = [z.z1Seconds, z.z2Seconds, z.z3Seconds].map((s) => (s / total) * 100);
  const floored = raw.map(Math.floor);
  let rest = 100 - floored.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (rest <= 0) break;
    floored[i]++;
    rest--;
  }
  return { z1: floored[0], z2: floored[1], z3: floored[2] };
}

/** One 100 %-stacked column per week, with hours and model for its tooltip. */
export function weekColumns(
  weeks: IntensityZones[],
  formatWeek: (isoDate: string) => string,
  modelLabel: (m: IntensityModel | null) => string,
): WeekColumn[] {
  return weeks
    .filter((w) => w.weekStart && totalSeconds(w) > 0)
    .map((w) => {
      const shares = zoneShares(w);
      const hours = Math.round((totalSeconds(w) / 3600) * 10) / 10;
      const label = formatWeek(w.weekStart!);
      return {
        weekStart: w.weekStart!,
        label,
        shares,
        hours,
        model: w.model,
        title: `${label} · ${hours} h · Z1 ${shares.z1} % · Z2 ${shares.z2} % · Z3 ${shares.z3} % · ${modelLabel(w.model)}`,
      };
    });
}

/** Most frequent weekly model (ties: the latest week's), null without any named week. */
export function dominantModel(weeks: IntensityZones[]): IntensityModel | null {
  const counts = new Map<IntensityModel, number>();
  let best: IntensityModel | null = null;
  for (const w of weeks) {
    if (!w.model) continue;
    const n = (counts.get(w.model) ?? 0) + 1;
    counts.set(w.model, n);
    if (!best || n >= (counts.get(best) ?? 0)) best = w.model;
  }
  return best;
}
