import { LiveAnnouncer } from '@angular/cdk/a11y';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { DayOfWeek, PlanWeek, TrainingPlan } from '../../../../models/plan.model';
import { Training } from '../../../../models/training.model';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { LoadPhase } from '../../../../utils/loadable.util';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import * as edit from '../plan-editing';
import { WorkoutSlot } from '../plan-editing';
import { openAtFirst, planTotals } from '../plan-view';
import {
  OpenedWorkout,
  PlanWeekRowComponent,
  WeekAction,
  WorkoutDrop,
} from '../plan-week-row/plan-week-row.component';
import { WorkoutPickerModalComponent } from '../workout-picker-modal/workout-picker-modal.component';

/** The day a workout is being picked for; `index` null adds one, else replaces that one. */
interface Picking {
  weekNumber: number;
  day: DayOfWeek;
  index: number | null;
  trainingId?: string;
  notes?: string;
}

/**
 * The weeks of a plan and everything that edits them. Every edit is a pure function from
 * `plan-editing.ts`; the edited plan is emitted and the page saves it.
 */
@Component({
  selector: 'app-plan-weeks',
  standalone: true,
  imports: [
    DragDropModule,
    IconComponent,
    PlanWeekRowComponent,
    TranslatePipe,
    WorkoutPickerModalComponent,
  ],
  templateUrl: './plan-weeks.component.html',
  styleUrl: './plan-weeks.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanWeeksComponent {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly injector = inject(Injector);
  private readonly phone = inject(BreakpointObserver).isMatched('(max-width: 900px)');

  readonly plan = input.required<TrainingPlan>();
  readonly trainings = input<Training[]>([]);
  readonly library = input<LoadPhase>('ready');
  readonly schedule = input<ScheduledWorkout[]>([]);
  /** Where the athlete is in the plan: the week in progress, or the one it was paused in. */
  readonly focusWeek = input(1);
  readonly running = input(false);
  readonly editable = input(false);
  readonly edited = output<TrainingPlan>();
  readonly opened = output<OpenedWorkout>();
  readonly retryLibrary = output<void>();

  readonly picking = signal<Picking | null>(null);
  readonly trainingMap = computed(() => new Map(this.trainings().map((t) => [t.id, t])));
  readonly maxTss = computed(() => planTotals(this.plan(), this.trainingMap()).maxTss);

  // ── Folding ─────────────────────────────────────────────

  /** Weeks the user folded or unfolded; the others follow {@link openAtFirst}. */
  private readonly folding = signal<ReadonlyMap<number, boolean>>(new Map());
  readonly allOpen = computed(() => this.plan().weeks.every((w) => this.isOpen(w)));

  isOpen(week: PlanWeek): boolean {
    return (
      this.folding().get(week.weekNumber) ??
      openAtFirst(this.plan(), week, this.focusWeek(), this.phone)
    );
  }

  setOpen(weekNumber: number, open: boolean): void {
    this.folding.update((map) => new Map(map).set(weekNumber, open));
  }

  setAll(open: boolean): void {
    this.folding.set(new Map(this.plan().weeks.map((w) => [w.weekNumber, open])));
  }

  /** Unfold a week and bring it on screen. */
  show(weekNumber: number): void {
    this.setOpen(weekNumber, true);
    afterNextRender(
      () =>
        document
          .querySelector(`[data-week="${weekNumber}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      { injector: this.injector },
    );
  }

  /** Dates are only shown when they are settled: not on a draft, nor ahead of a pause. */
  datedFrom(week: PlanWeek): string | null {
    const plan = this.plan();
    const settled =
      plan.status !== 'DRAFT' && (plan.status !== 'PAUSED' || week.weekNumber <= this.focusWeek());
    return settled ? plan.startDate : null;
  }

  // ── Editing ─────────────────────────────────────────────

  private apply(next: TrainingPlan): void {
    if (next !== this.plan()) this.edited.emit(next);
  }

  onWeekAction(week: PlanWeek, action: WeekAction): void {
    switch (action) {
      case 'duplicate':
        this.apply(edit.duplicateWeek(this.plan(), week.weekNumber));
        break;
      case 'copyToFollowing':
        this.apply(edit.copyWeekToFollowing(this.plan(), week.weekNumber));
        break;
      case 'clear':
        this.apply(edit.clearWeek(this.plan(), week.weekNumber));
        break;
      case 'remove':
        void this.confirmRemoveWeek(week);
        break;
    }
  }

  /** Removing a week that still holds workouts asks first. */
  private async confirmRemoveWeek(week: PlanWeek): Promise<void> {
    if (edit.weekTotals(week, new Map()).workouts > 0) {
      const confirmed = await this.confirmDialog.ask({
        message: this.translate.instant('PLANS.CONFIRM_REMOVE_WEEK', { n: week.weekNumber }),
        danger: true,
      });
      if (!confirmed) return;
    }
    this.apply(edit.removeWeek(this.plan(), week.weekNumber));
  }

  onWeekMeta(week: PlanWeek, meta: { label?: string; targetTss?: number }): void {
    this.apply(edit.updateWeekMeta(this.plan(), week.weekNumber, meta.label, meta.targetTss));
  }

  addWeek(): void {
    this.setOpen(this.plan().weeks.length + 1, true);
    this.apply(edit.addWeek(this.plan()));
  }

  moveWorkout(drop: WorkoutDrop): void {
    this.apply(edit.moveWorkout(this.plan(), drop.from, drop.to));
  }

  /** From the menu: the focus goes along, so the workout can be moved on day by day. */
  shiftWorkout(slot: WorkoutSlot, delta: -1 | 1): void {
    const plan = this.plan();
    const to = edit.neighbourDay(slot, delta, plan.weeks.length);
    if (!to) return;
    this.setOpen(to.weekNumber, true);
    const index =
      plan.weeks
        .find((w) => w.weekNumber === to.weekNumber)
        ?.days.find((d) => d.dayOfWeek === to.day)?.trainingIds.length ?? 0;
    this.moveWorkout({ from: slot, to: { ...to, index } });
    void this.announcer.announce(
      this.translate.instant('PLANS.MOVED_TO_DAY', {
        day: this.translate.instant(`NOTATION_IMPORT.DAYS.${to.day}`),
        week: to.weekNumber,
      }),
    );
    afterNextRender(
      () => {
        const menus = document.querySelectorAll<HTMLElement>(
          `[data-week="${to.weekNumber}"] [data-day="${to.day}"] .workout-more`,
        );
        menus[menus.length - 1]?.focus();
      },
      { injector: this.injector },
    );
  }

  removeWorkout(slot: WorkoutSlot): void {
    this.apply(edit.removeWorkout(this.plan(), slot));
  }

  // ── Workout picker ──────────────────────────────────────

  /** Add a workout to a day (triathletes often have two or more a day). */
  pickFor(week: PlanWeek, day: DayOfWeek): void {
    const notes = week.days.find((d) => d.dayOfWeek === day)?.notes;
    this.picking.set({ weekNumber: week.weekNumber, day, index: null, notes });
  }

  /** Replace (or remove) one workout of a day. */
  pickInstead(week: PlanWeek, slot: WorkoutSlot): void {
    const planDay = week.days.find((d) => d.dayOfWeek === slot.day);
    if (!planDay) return;
    this.picking.set({
      ...slot,
      trainingId: planDay.trainingIds[slot.index],
      notes: planDay.notes,
    });
  }

  onPicked(result: { trainingId: string; notes: string } | null): void {
    const pick = this.picking();
    this.picking.set(null);
    if (!pick) return;
    const slot: WorkoutSlot = { ...pick, index: pick.index ?? -1 };
    if (!result) {
      if (pick.index !== null) this.removeWorkout(slot);
      return;
    }
    const next =
      pick.index !== null
        ? edit.replaceWorkout(this.plan(), slot, result.trainingId)
        : edit.addWorkout(this.plan(), slot.weekNumber, slot.day, result.trainingId);
    this.apply(edit.setDayNotes(next, slot.weekNumber, slot.day, result.notes ?? ''));
  }
}
