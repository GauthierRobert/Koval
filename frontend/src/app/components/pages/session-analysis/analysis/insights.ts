import { Climb } from './climbs';
import { DecouplingAnalysis } from './decoupling';
import { BestEffort, IntensityProfile, SessionOverview } from './overview';
import { ZoneDistEntry } from './zones';
import { AnalysisSectionId } from '../analysis-sections';
import { formatFixed } from '../../../shared/format/format.utils';

export type InsightIcon = 'intensity' | 'zone' | 'heart' | 'mountain' | 'bolt';

/** One plain-language finding, with the section that explains it. */
export interface Insight {
  id: string;
  icon: InsightIcon;
  titleKey: string;
  titleParams?: Record<string, string | number>;
  detailKey: string;
  detailParams?: Record<string, string | number>;
  section: AnalysisSectionId;
  /** Status tone, only for findings that are a verdict (good / watch / poor). */
  tone?: 'good' | 'watch' | 'poor';
}

export interface InsightInputs {
  intensity: IntensityProfile | null;
  zones: ZoneDistEntry[];
  decoupling: DecouplingAnalysis | null;
  climbs: Climb[];
  overview: SessionOverview | null;
  efforts: BestEffort[];
  ftp: number | null;
}

/** Up to four findings, most telling first: how the session was distributed, then what stood out. */
export function buildInsights(i: InsightInputs): Insight[] {
  const out: Insight[] = [];

  if (i.intensity) {
    const { lowPct, moderatePct, highPct, model } = i.intensity;
    out.push({
      id: 'intensity',
      icon: 'intensity',
      titleKey: `ANALYSIS.INSIGHT.SPLIT_${model.toUpperCase()}`,
      detailKey: 'ANALYSIS.INSIGHT.MODEL_DETAIL',
      detailParams: { low: lowPct, moderate: moderatePct, high: highPct },
      section: 'overview',
    });
  }

  const dominant = i.zones.reduce<ZoneDistEntry | null>(
    (best, z) => (!best || z.seconds > best.seconds ? z : best),
    null,
  );
  // Says the same as the split above, less well: only without it.
  if (!i.intensity && dominant && dominant.seconds > 0) {
    out.push({
      id: 'zone',
      icon: 'zone',
      titleKey: 'ANALYSIS.INSIGHT.ZONE_TITLE',
      titleParams: { zone: dominant.label },
      detailKey: 'ANALYSIS.INSIGHT.ZONE_DETAIL',
      detailParams: { pct: dominant.percentage, desc: dominant.description || dominant.label },
      section: 'overview',
    });
  }

  if (i.decoupling) {
    const d = i.decoupling;
    out.push({
      id: 'decoupling',
      icon: 'heart',
      titleKey: `ANALYSIS.INSIGHT.DECOUPLING_${d.level.toUpperCase()}`,
      detailKey: d.pct >= 0 ? 'ANALYSIS.INSIGHT.DRIFT_DOWN' : 'ANALYSIS.INSIGHT.DRIFT_UP',
      detailParams: { pct: formatFixed(Math.abs(d.pct), 1) },
      section: 'endurance',
      tone: d.level === 'good' ? 'good' : d.level === 'moderate' ? 'watch' : 'poor',
    });
  }

  if (i.climbs.length) {
    const hardest = i.climbs.reduce((a, c) => (c.gainM > a.gainM ? c : a));
    out.push({
      id: 'climbs',
      icon: 'mountain',
      titleKey:
        i.climbs.length === 1 ? 'ANALYSIS.INSIGHT.CLIMBS_ONE' : 'ANALYSIS.INSIGHT.CLIMBS_MANY',
      titleParams: { count: i.climbs.length },
      detailKey: 'ANALYSIS.INSIGHT.CLIMBS_DETAIL',
      detailParams: { gain: hardest.gainM, grade: formatFixed(hardest.gradePct, 1) },
      section: 'terrain',
    });
  }

  const peak = i.efforts.find((e) => e.key === '20MIN') ?? i.efforts.at(-1);
  if (peak && peak.kind === 'power' && i.ftp && out.length < 4) {
    out.push({
      id: 'peak',
      icon: 'bolt',
      titleKey: 'ANALYSIS.INSIGHT.PEAK_TITLE',
      titleParams: { window: peak.label, watts: peak.value },
      detailKey: 'ANALYSIS.INSIGHT.PEAK_DETAIL',
      detailParams: { pct: Math.round((peak.value / i.ftp) * 100) },
      section: 'power',
    });
  }
  return out.slice(0, 4);
}
