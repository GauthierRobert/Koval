import { formatEffortDuration } from '../../../../utils/effort-duration.util';

export interface CurvePoint {
  duration: number;
  label: string;
  power: number;
}

export function toCurvePoints(data: Record<number, number>): CurvePoint[] {
  return Object.entries(data ?? {})
    .map(([dur, power]) => ({
      duration: Number(dur),
      power: Number(power),
      label: formatEffortDuration(Number(dur)),
    }))
    .filter((e) => Number.isFinite(e.power) && e.power > 0)
    .sort((a, b) => a.duration - b.duration);
}

/** Log-scale X position (0..1) for a duration within the point set's range. */
export function curveXRatio(duration: number, points: CurvePoint[]): number {
  const minDur = points[0].duration;
  const maxDur = points[points.length - 1].duration;
  if (maxDur === minDur) return 0.5;
  return (Math.log(duration) - Math.log(minDur)) / (Math.log(maxDur) - Math.log(minDur));
}

export function curveMargins(width: number): { mL: number; mR: number } {
  return width < 500 ? { mL: 46, mR: 24 } : { mL: 52, mR: 28 };
}

export const CURVE_MARGINS_Y: { mT: number; mB: number } = { mT: 14, mB: 22 };

/**
 * Picks a Y axis ceiling and gridline step for the power curve. The ceiling is kept
 * close to 20% above the highest sample (never the runaway 1/2/5×10ⁿ jump that pushed
 * a 1200 W sprint up to a 2000 W axis), while the step stays a round value so labels
 * read cleanly. Targets ~7 intervals so the axis carries more gridlines.
 */
export function niceAxis(maxPower: number, targetSteps = 7): { yMax: number; step: number } {
  if (maxPower <= 0) return { yMax: 1, step: 1 };
  const rawMax = maxPower * 1.2;
  const rawStep = rawMax / targetSteps;
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow;
  let nice: number;
  if (norm <= 1) nice = 1;
  else if (norm <= 2) nice = 2;
  else if (norm <= 2.5) nice = 2.5;
  else if (norm <= 5) nice = 5;
  else nice = 10;
  const step = nice * pow;
  return { yMax: Math.ceil(rawMax / step) * step, step };
}

export interface CurveTheme {
  gridColor: string;
  textColor: string;
  font: string;
}

/** Colours and font for the canvas, which cannot read CSS variables itself. */
export function resolveCurveTheme(canvas: Element): CurveTheme {
  const s = getComputedStyle(canvas);
  const read = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    gridColor: read('--overlay-10', 'rgba(128,128,128,0.15)'),
    textColor: read('--text-muted', '#888'),
    font: `11px ${s.fontFamily || 'sans-serif'}`,
  };
}
