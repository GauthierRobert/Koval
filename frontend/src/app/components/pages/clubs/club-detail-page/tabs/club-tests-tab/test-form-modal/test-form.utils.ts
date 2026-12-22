import {
  CreateClubTestRequest,
  TestSegment,
} from '../../../../../../../services/club-test.service';

/** SpEL-safe short ID — `<prefix><8 hex chars>`. Retries on the rare collision with existing IDs. */
export function newTestItemId(prefix: 's' | 'r', existing: string[]): string {
  const taken = new Set(existing);
  for (let i = 0; i < 8; i++) {
    const candidate = prefix + Math.random().toString(16).slice(2, 10).padEnd(8, '0');
    if (!taken.has(candidate)) return candidate;
  }
  return prefix + Date.now().toString(16);
}

/** Formula variable that stands for a segment's result. */
export function segmentVariable(seg: TestSegment): string {
  return seg.id ? `#seg_${seg.id}` : '';
}

/** Division that turns a time into a pace, as the ready-made tests write it. */
const PACE_CALLS = /#secondsPer(Km|100m)\(([^,]+), *(\d+)\)/g;

function paceAsDivision(_call: string, per: string, time: string, meters: string): string {
  const parts = Number(meters) / (per === 'Km' ? 1000 : 100);
  return `${/ [-+] /.test(time) ? `(${time})` : time} / ${parts}`;
}

/** Formula as a person reads it: `#round(#seg_ab12 * 0.95)` becomes `20 min all-out × 0.95`. */
export function readableFormula(expression: string, segments: TestSegment[]): string {
  const named = segments
    .filter((seg) => seg.id && seg.label)
    .sort((a, b) => b.id.length - a.id.length)
    .reduce(
      (text, seg) => text.replaceAll(segmentVariable(seg), seg.label),
      expression.replace(PACE_CALLS, paceAsDivision).replace(/^#round\((.*)\)$/, '$1'),
    );
  return named.replaceAll(' * ', ' × ').replaceAll(' / ', ' ÷ ').replaceAll(' - ', ' − ');
}

/** What the backend would refuse, each as a translation key next to the field it is about. */
export interface TestFormProblems {
  name: string | null;
  /** No effort at all. */
  segments: string | null;
  /** Per effort id: its name or its length is missing. */
  segmentName: ReadonlySet<string>;
  segmentLength: ReadonlySet<string>;
  metric: string | null;
  target: string | null;
  /** Ids of the custom profile values without a name. */
  ruleKey: ReadonlySet<string>;
  ruleFormula: ReadonlySet<string>;
}

export function testFormProblems(req: CreateClubTestRequest): TestFormProblems {
  const { segments = [], referenceUpdates: rules = [] } = req;
  const { rankingMetric: metric, rankingTarget: target } = req;
  const ids = (list: Array<{ id: string }>) => new Set(list.map((x) => x.id));
  const targets = metric === 'TIME_OF_SEGMENT' ? segments : rules;
  const needsTarget = req.competitionMode && !!metric && metric !== 'SUM_OF_TIMES';
  return {
    name: req.name.trim() ? null : 'CLUB_TESTS.HINT_NAME_REQUIRED',
    segments: segments.length ? null : 'CLUB_TESTS.HINT_SEGMENT_REQUIRED',
    segmentName: ids(segments.filter((s) => !s.label?.trim())),
    segmentLength: ids(segments.filter((s) => !s.distanceMeters && !s.durationSeconds)),
    metric: req.competitionMode && !metric ? 'CLUB_TESTS.METRIC_REQUIRED' : null,
    target:
      needsTarget && !targets.some((t) => t.id === target) ? 'CLUB_TESTS.TARGET_REQUIRED' : null,
    ruleFormula: ids(rules.filter((r) => !r.formulaExpression?.trim())),
    ruleKey: ids(rules.filter((r) => r.target === 'CUSTOM' && !r.customKey?.trim())),
  };
}

export function hasProblems(p: TestFormProblems): boolean {
  return (
    !!(p.name || p.segments || p.metric || p.target) ||
    p.segmentName.size + p.segmentLength.size + p.ruleKey.size + p.ruleFormula.size > 0
  );
}
