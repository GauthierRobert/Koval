import { LiveMetrics } from '../../../services/sensor-fusion.util';
import { ActiveSessionState } from '../../../services/workout-session.util';
import { formatTimeMS } from '../../shared/format/format.utils';
import { currentTargetPercent, targetMatch } from './live-format';

/** What the picture-in-picture window draws (see PipService.updateCanvas). */
export interface PipData {
  power: number;
  target: number;
  hr: number;
  time: string;
  color: string;
  blockLabel: string;
  nextStepLabel: string;
  nextStepPower: number;
  totalTime: string;
  isPaused: boolean;
}

const MATCH_COLOR = {
  on: '--success-color',
  near: '--accent-color',
  off: '--danger-color',
  none: '--text-color',
} as const;

export function buildPipData(
  state: ActiveSessionState,
  metrics: LiveMetrics,
  ftp: number | null | undefined,
  finishLabel: string,
): PipData {
  const block = state.flatBlocks[state.currentBlockIndex];
  const next = state.flatBlocks[state.currentBlockIndex + 1];
  const timed = (block?.durationSeconds ?? 0) > 0;
  return {
    power: metrics.power,
    target: state.targetWatts ?? currentTargetPercent(state),
    hr: metrics.heartRate || 0,
    time: formatTimeMS(timed ? state.remainingBlockSeconds : state.blockElapsedSeconds),
    color: cssColor(MATCH_COLOR[targetMatch(metrics.power, state.targetWatts)]),
    blockLabel: block?.label || state.training?.title || '',
    nextStepLabel: next?.label || finishLabel,
    nextStepPower:
      next && ftp
        ? Math.round((ftp * (next.intensityTarget || 0) * state.intensityPercent) / 10000)
        : 0,
    totalTime: formatTimeMS(state.elapsedTotalSeconds),
    isPaused: state.isPaused,
  };
}

/** The PiP window is a canvas, which cannot read CSS variables: resolve the theme colour. */
function cssColor(variable: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || '#e5e7eb';
}
