import { DayOfWeek, PlanDay, PlanWeek, TrainingPlan } from '../../../models/plan.model';
import { Training } from '../../../models/training.model';

/**
 * Pure, immutable edits on a training plan's week structure. Each returns a new plan, so the
 * page can apply it optimistically and roll back to the previous object if the save fails.
 */

export const PLAN_DAYS: DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

export interface WorkoutSlot {
  weekNumber: number;
  day: DayOfWeek;
  /** Index within the day's trainingIds. */
  index: number;
}

export interface WeekTotals {
  workouts: number;
  durationSeconds: number;
  tss: number;
}

function cloneDays(days: PlanDay[]): PlanDay[] {
  // Copies are new planned days: they must not point at the source week's calendar entries.
  return days.map((d) => ({ ...d, trainingIds: [...d.trainingIds], scheduledWorkoutIds: [] }));
}

function withWeeks(plan: TrainingPlan, weeks: PlanWeek[]): TrainingPlan {
  const renumbered = weeks.map((w, i) => ({ ...w, weekNumber: i + 1 }));
  return { ...plan, weeks: renumbered, durationWeeks: renumbered.length };
}

function mapWeek(
  plan: TrainingPlan,
  weekNumber: number,
  fn: (w: PlanWeek) => PlanWeek,
): TrainingPlan {
  return { ...plan, weeks: plan.weeks.map((w) => (w.weekNumber === weekNumber ? fn(w) : w)) };
}

/** Append an empty week at the end of the plan. */
export function addWeek(plan: TrainingPlan): TrainingPlan {
  return withWeeks(plan, [...plan.weeks, { weekNumber: plan.weeks.length + 1, days: [] }]);
}

/** Remove a week; later weeks shift up. A plan always keeps at least one week. */
export function removeWeek(plan: TrainingPlan, weekNumber: number): TrainingPlan {
  if (plan.weeks.length <= 1) return plan;
  return withWeeks(
    plan,
    plan.weeks.filter((w) => w.weekNumber !== weekNumber),
  );
}

/** Insert a copy of a week right after it (label, target and workouts). */
export function duplicateWeek(plan: TrainingPlan, weekNumber: number): TrainingPlan {
  const idx = plan.weeks.findIndex((w) => w.weekNumber === weekNumber);
  if (idx < 0) return plan;
  const src = plan.weeks[idx];
  const copy: PlanWeek = { ...src, days: cloneDays(src.days) };
  const weeks = [...plan.weeks];
  weeks.splice(idx + 1, 0, copy);
  return withWeeks(plan, weeks);
}

/** Overwrite every following week's workouts with this week's (keeps their labels/targets). */
export function copyWeekToFollowing(plan: TrainingPlan, weekNumber: number): TrainingPlan {
  const src = plan.weeks.find((w) => w.weekNumber === weekNumber);
  if (!src) return plan;
  return {
    ...plan,
    weeks: plan.weeks.map((w) =>
      w.weekNumber > weekNumber ? { ...w, days: cloneDays(src.days) } : w,
    ),
  };
}

/** Remove every workout from a week. */
export function clearWeek(plan: TrainingPlan, weekNumber: number): TrainingPlan {
  return mapWeek(plan, weekNumber, (w) => ({ ...w, days: [] }));
}

export function updateWeekMeta(
  plan: TrainingPlan,
  weekNumber: number,
  label: string | undefined,
  targetTss: number | undefined,
): TrainingPlan {
  return mapWeek(plan, weekNumber, (w) => ({ ...w, label, targetTss }));
}

function setDay(week: PlanWeek, day: DayOfWeek, update: (d: PlanDay) => PlanDay): PlanWeek {
  const existing = week.days.find((d) => d.dayOfWeek === day) ?? {
    dayOfWeek: day,
    trainingIds: [],
    scheduledWorkoutIds: [],
  };
  const next = update({ ...existing, trainingIds: [...existing.trainingIds] });
  const others = week.days.filter((d) => d.dayOfWeek !== day);
  const days = next.trainingIds.length || next.notes ? [...others, next] : others;
  days.sort((a, b) => PLAN_DAYS.indexOf(a.dayOfWeek) - PLAN_DAYS.indexOf(b.dayOfWeek));
  return { ...week, days };
}

/** Add a workout to a day (no-op if it is already there). */
export function addWorkout(
  plan: TrainingPlan,
  weekNumber: number,
  day: DayOfWeek,
  trainingId: string,
): TrainingPlan {
  return mapWeek(plan, weekNumber, (w) =>
    setDay(w, day, (d) =>
      d.trainingIds.includes(trainingId)
        ? d
        : { ...d, trainingIds: [...d.trainingIds, trainingId] },
    ),
  );
}

/** Remove the workout at a slot; an emptied day without notes disappears. */
export function removeWorkout(plan: TrainingPlan, slot: WorkoutSlot): TrainingPlan {
  return mapWeek(plan, slot.weekNumber, (w) =>
    setDay(w, slot.day, (d) => {
      const trainingIds = d.trainingIds.filter((_, i) => i !== slot.index);
      return { ...d, trainingIds, notes: trainingIds.length ? d.notes : undefined };
    }),
  );
}

/** Swap the workout at a slot for another one (removes it if that one is already on the day). */
export function replaceWorkout(
  plan: TrainingPlan,
  slot: WorkoutSlot,
  trainingId: string,
): TrainingPlan {
  return mapWeek(plan, slot.weekNumber, (w) =>
    setDay(w, slot.day, (d) => {
      const ids = d.trainingIds.map((id, i) => (i === slot.index ? trainingId : id));
      return { ...d, trainingIds: ids.filter((id, i) => ids.indexOf(id) === i) };
    }),
  );
}

/** Set (or clear, with an empty string) the coaching notes of a day. */
export function setDayNotes(
  plan: TrainingPlan,
  weekNumber: number,
  day: DayOfWeek,
  notes: string,
): TrainingPlan {
  return mapWeek(plan, weekNumber, (w) =>
    setDay(w, day, (d) => ({ ...d, notes: notes.trim() || undefined })),
  );
}

/** The day before or after `slot`, across weeks; null outside the plan. */
export function neighbourDay(
  slot: WorkoutSlot,
  delta: -1 | 1,
  weeks: number,
): { weekNumber: number; day: DayOfWeek } | null {
  const at = (slot.weekNumber - 1) * 7 + PLAN_DAYS.indexOf(slot.day) + delta;
  if (at < 0 || at >= weeks * 7) return null;
  return { weekNumber: Math.floor(at / 7) + 1, day: PLAN_DAYS[at % 7] };
}

/** Move a workout to another day (any week), at the given position. */
export function moveWorkout(
  plan: TrainingPlan,
  from: WorkoutSlot,
  to: { weekNumber: number; day: DayOfWeek; index: number },
): TrainingPlan {
  const trainingId = plan.weeks
    .find((w) => w.weekNumber === from.weekNumber)
    ?.days.find((d) => d.dayOfWeek === from.day)?.trainingIds[from.index];
  if (!trainingId) return plan;
  const sameDay = from.weekNumber === to.weekNumber && from.day === to.day;
  if (sameDay) {
    return mapWeek(plan, from.weekNumber, (w) =>
      setDay(w, from.day, (d) => {
        const ids = [...d.trainingIds];
        ids.splice(from.index, 1);
        ids.splice(Math.min(to.index, ids.length), 0, trainingId);
        return { ...d, trainingIds: ids };
      }),
    );
  }
  const removed = removeWorkout(plan, from);
  return mapWeek(removed, to.weekNumber, (w) =>
    setDay(w, to.day, (d) => {
      if (d.trainingIds.includes(trainingId)) return d;
      const ids = [...d.trainingIds];
      ids.splice(Math.min(to.index, ids.length), 0, trainingId);
      return { ...d, trainingIds: ids };
    }),
  );
}

/** Planned volume of a week from its workouts' estimates. */
export function weekTotals(week: PlanWeek, trainings: Map<string, Training>): WeekTotals {
  let workouts = 0;
  let durationSeconds = 0;
  let tss = 0;
  for (const day of week.days) {
    for (const id of day.trainingIds) {
      const t = trainings.get(id);
      workouts++;
      durationSeconds += t?.estimatedDurationSeconds ?? 0;
      tss += t?.estimatedTss ?? 0;
    }
  }
  return { workouts, durationSeconds, tss: Math.round(tss) };
}
