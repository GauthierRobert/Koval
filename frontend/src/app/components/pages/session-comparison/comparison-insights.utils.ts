import { ComparisonSessionEntry } from '../../../services/session-comparison.service';
import { formatTimeText } from '../../shared/format/format.utils';
import {
  DeltaTone,
  SessionIdentity,
  efficiencyFactor,
  positive,
  round,
  sessionIdentity,
} from './comparison.utils';

/** Plain-language takeaways of a comparison (load, duration, aerobic efficiency, best efforts). */
const KEY_EFFORTS = [
  { seconds: 60, label: '1 min' },
  { seconds: 300, label: '5 min' },
  { seconds: 1200, label: '20 min' },
];

export interface Insight {
  tone: DeltaTone;
  /** Translation key; params are passed to the translate pipe as-is. */
  key: string;
  params: Record<string, string | number>;
  /** Session the insight is about (badge shown in front). */
  subject: SessionIdentity;
}

const LOAD_THRESHOLD_PCT = 5;
const EFFICIENCY_THRESHOLD_PCT = 2;
const DURATION_THRESHOLD_PCT = 10;

function pctDiff(v: number, ref: number): number {
  return ((v - ref) / ref) * 100;
}

/**
 * Plain-language highlights, one or two per compared session, plus one per session holding a best
 * effort for cycling. Ordered by session so the list reads B, C, D.
 */
export function buildInsights(sessions: ComparisonSessionEntry[], sport: string): Insight[] {
  if (sessions.length < 2) return [];
  const ref = sessions[0];
  const refId = sessionIdentity(0);
  const out: Insight[] = [];

  sessions.slice(1).forEach((s, k) => {
    const id = sessionIdentity(k + 1);
    const base = { subject: id };
    const common = { session: id.letter, reference: refId.letter };

    const tss = positive(s.tss);
    const refTss = positive(ref.tss);
    if (tss && refTss && Math.abs(pctDiff(tss, refTss)) >= LOAD_THRESHOLD_PCT) {
      const pct = pctDiff(tss, refTss);
      out.push({
        ...base,
        tone: 'neutral',
        key: pct > 0 ? 'SESSION_COMPARE.INSIGHT_LOAD_HIGHER' : 'SESSION_COMPARE.INSIGHT_LOAD_LOWER',
        params: {
          ...common,
          pct: Math.round(Math.abs(pct)),
          value: round(tss),
          refValue: round(refTss),
        },
      });
    } else {
      const dur = positive(s.totalDurationSeconds);
      const refDur = positive(ref.totalDurationSeconds);
      if (dur && refDur && Math.abs(pctDiff(dur, refDur)) >= DURATION_THRESHOLD_PCT) {
        out.push({
          ...base,
          tone: 'neutral',
          key:
            dur > refDur
              ? 'SESSION_COMPARE.INSIGHT_DURATION_LONGER'
              : 'SESSION_COMPARE.INSIGHT_DURATION_SHORTER',
          params: { ...common, diff: formatTimeText(Math.abs(dur - refDur)) },
        });
      }
    }

    const ef = efficiencyFactor(s, sport);
    const refEf = efficiencyFactor(ref, sport);
    if (ef && refEf) {
      const pct = pctDiff(ef, refEf);
      if (Math.abs(pct) >= EFFICIENCY_THRESHOLD_PCT) {
        const better = pct > 0;
        const outputKey = sport === 'CYCLING' ? 'POWER' : 'SPEED';
        out.push({
          ...base,
          tone: better ? 'better' : 'worse',
          key: `SESSION_COMPARE.INSIGHT_EFFICIENCY_${better ? 'BETTER' : 'WORSE'}_${outputKey}`,
          params: {
            ...common,
            pct: Math.round(Math.abs(pct)),
            hr: round(s.avgHR ?? 0),
            refHr: round(ref.avgHR ?? 0),
          },
        });
      } else {
        out.push({
          ...base,
          tone: 'same',
          key: 'SESSION_COMPARE.INSIGHT_EFFICIENCY_SAME',
          params: common,
        });
      }
    }
  });

  if (sport === 'CYCLING') {
    out.push(...bestEffortInsights(sessions));
  }
  return out;
}

/** One line per session that holds a best effort: "B holds the best power over 1 min (420 W)". */
function bestEffortInsights(sessions: ComparisonSessionEntry[]): Insight[] {
  const held = sessions.map((): string[] => []);
  for (const effort of KEY_EFFORTS) {
    const values = sessions.map((s) => positive(s.powerCurve?.[String(effort.seconds)]) ?? 0);
    if (values.filter((v) => v > 0).length < 2) continue;
    const best = Math.max(...values);
    held[values.indexOf(best)].push(`${effort.label} (${round(best)} W)`);
  }
  return held.flatMap((efforts, i): Insight[] =>
    efforts.length === 0
      ? []
      : [
          {
            subject: sessionIdentity(i),
            tone: 'neutral',
            key: 'SESSION_COMPARE.INSIGHT_BEST_EFFORTS',
            params: { session: sessionIdentity(i).letter, efforts: efforts.join(', ') },
          },
        ],
  );
}
