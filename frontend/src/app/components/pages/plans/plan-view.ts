import { PlanWeek, TrainingPlan } from '../../../models/plan.model';
import { Training } from '../../../models/training.model';
import { uiLocale } from '../../../utils/locale.util';
import { dateOfKey, PlanTiming } from './plan-status';
import { WeekTotals, weekTotals } from './plan-editing';

/** Pure view helpers of the plan page. */

export interface PlanTotals {
  perWeek: WeekTotals[];
  workouts: number;
  hours: number;
  tss: number;
  /** Heaviest planned or target week, to scale the load bars. */
  maxTss: number;
}

export function planTotals(plan: TrainingPlan, trainings: Map<string, Training>): PlanTotals {
  const perWeek = plan.weeks.map((w) => weekTotals(w, trainings));
  return {
    perWeek,
    workouts: perWeek.reduce((n, w) => n + w.workouts, 0),
    hours: Math.round(perWeek.reduce((n, w) => n + w.durationSeconds, 0) / 360) / 10,
    tss: perWeek.reduce((n, w) => n + w.tss, 0),
    maxTss: Math.max(1, ...perWeek.map((w) => w.tss), ...plan.weeks.map((w) => w.targetTss ?? 0)),
  };
}

export interface PlanStep {
  title: string;
  text: string;
  params: Record<string, unknown>;
}

const step = (key: string, params: Record<string, unknown> = {}): PlanStep => ({
  title: `PLANS.${key}_TITLE`,
  text: `PLANS.${key}_HINT`,
  params,
});

/** What to do now, or null when the week in progress already says it. */
export function nextStep(
  plan: TrainingPlan,
  workouts: number,
  timing: PlanTiming | null,
  stoppedWeek: number,
): PlanStep | null {
  switch (plan.status) {
    case 'DRAFT':
      return workouts ? step('DRAFT', { count: workouts }) : step('EMPTY_PLAN');
    case 'PAUSED':
      return step('PAUSED', { week: stoppedWeek, total: plan.weeks.length });
    case 'ACTIVE':
      if (timing?.state === 'over') return step('OVER');
      return timing?.state === 'upcoming'
        ? step('UPCOMING', {
            date: dateOfKey(plan.startDate).toLocaleDateString(uiLocale(), {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            }),
          })
        : null;
    default:
      return null;
  }
}

/**
 * Weeks shown open at first. A plan being followed opens where the athlete is and folds what is
 * behind; a phone shows one week at a time, or seven days times twelve weeks is an endless page.
 */
export function openAtFirst(
  plan: TrainingPlan,
  week: PlanWeek,
  focusWeek: number,
  phone: boolean,
): boolean {
  if (plan.weeks.length === 1) return true;
  if (plan.status === 'COMPLETED' || plan.status === 'CANCELLED') return false;
  // The week in progress is already listed at the top of the page.
  if (phone) return plan.status !== 'ACTIVE' && week.weekNumber === focusWeek;
  return plan.status === 'DRAFT' || week.weekNumber >= focusWeek;
}
