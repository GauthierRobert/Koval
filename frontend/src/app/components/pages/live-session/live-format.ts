import { ActiveSessionState, targetPercentAt } from '../../../services/workout-session.util';

/** How close the rider is to the target: drives the colour of the power figure. */
export type TargetMatch = 'none' | 'on' | 'near' | 'off';

/** Current target in % of threshold, after the rider's intensity adjustment. */
export function currentTargetPercent(state: ActiveSessionState): number {
  const block = state.flatBlocks[state.currentBlockIndex];
  if (!block) return 0;
  const planned = targetPercentAt(block, state.blockElapsedSeconds) ?? 0;
  return Math.round((planned * state.intensityPercent) / 100);
}

/** Within 5 % (10 W at least) is on target, three times that is near. */
export function targetMatch(power: number, target: number | null): TargetMatch {
  if (target === null || target <= 0) return 'none';
  const tolerance = Math.max(10, target * 0.05);
  const diff = Math.abs(target - power);
  if (diff <= tolerance) return 'on';
  return diff <= tolerance * 3 ? 'near' : 'off';
}
