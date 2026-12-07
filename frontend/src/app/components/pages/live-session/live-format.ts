import { Training } from '../../../models/training.model';
import { ActiveSessionState, targetPercentAt } from '../../../services/workout-session.util';
import { formatPace } from '../../shared/format/format.utils';

/** Athlete thresholds needed to turn a % target into watts or a pace. */
export interface Thresholds {
  ftp?: number | null;
  functionalThresholdPace?: number | null;
  criticalSwimSpeed?: number | null;
}

/** How close the rider is to the target: drives the colour of the power figure. */
export type TargetMatch = 'none' | 'on' | 'near' | 'off';

/** Current target in % of threshold, after the rider's intensity adjustment. */
export function currentTargetPercent(state: ActiveSessionState): number {
  const block = state.flatBlocks[state.currentBlockIndex];
  if (!block) return 0;
  const planned = targetPercentAt(block, state.blockElapsedSeconds) ?? 0;
  return Math.round((planned * state.intensityPercent) / 100);
}

/** The target as the athlete reads it: watts, a pace, or a bare % without thresholds. */
export function formatTarget(percent: number, training: Training | null, t: Thresholds): string {
  if (!training || percent <= 0) return '';
  const sport = training.sportType;
  if (sport === 'CYCLING') return t.ftp ? `${Math.round((percent * t.ftp) / 100)}` : `${percent}%`;
  const threshold =
    sport === 'RUNNING'
      ? t.functionalThresholdPace
      : sport === 'SWIMMING'
        ? t.criticalSwimSpeed
        : null;
  if (!threshold) return `${percent}%`;
  return formatPace(threshold / (percent / 100));
}

export function targetUnit(
  sport: Training['sportType'] | undefined,
  hasThreshold: boolean,
): string {
  if (!hasThreshold) return '';
  if (sport === 'CYCLING') return 'W';
  if (sport === 'RUNNING') return '/km';
  if (sport === 'SWIMMING') return '/100m';
  return '';
}

/** Within 5 % (10 W at least) is on target, three times that is near. */
export function targetMatch(power: number, target: number | null): TargetMatch {
  if (target === null || target <= 0) return 'none';
  const tolerance = Math.max(10, target * 0.05);
  const diff = Math.abs(target - power);
  if (diff <= tolerance) return 'on';
  return diff <= tolerance * 3 ? 'near' : 'off';
}
