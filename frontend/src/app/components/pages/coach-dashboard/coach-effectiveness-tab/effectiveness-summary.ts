import { TrainingEffectivenessReport } from '../../../../services/training-effectiveness.service';

const TWENTY_MINUTES = 1200;
/** Watts below which the change of a 20-minute best is noise (same limit as the backend). */
const FLAT_WATTS = 5;

export interface EffectivenessSummary {
  /** Key and watts of the sentence about the 20-minute power. */
  power: string;
  watts: number;
  /** Family with the best return, when one has a return above zero. */
  best: { family: string; watts: number; sessions: number } | null;
}

/** The figures behind `report.summary`, which the API only writes in English. */
export function effectivenessSummary(report: TrainingEffectivenessReport): EffectivenessSummary {
  const gain = report.curveGains[TWENTY_MINUTES] ?? 0;
  const top = report.families[0];
  const watts = top?.estimatedWattsPer1000Tss ?? 0;
  return {
    power: gain > FLAT_WATTS ? 'ROSE' : gain < -FLAT_WATTS ? 'FELL' : 'FLAT',
    watts: Math.round(Math.abs(gain)),
    best: top && watts > 0 ? { family: top.family, watts, sessions: top.sessionCount } : null,
  };
}
