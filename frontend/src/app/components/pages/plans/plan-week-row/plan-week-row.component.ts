import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Injector,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DayOfWeek, PlanDay, PlanWeek } from '../../../../models/plan.model';
import { LoadPhase } from '../../../../utils/loadable.util';
import { Training } from '../../../../models/training.model';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { toDateKey } from '../../../../utils/date.utils';
import { uiLocale } from '../../../../utils/locale.util';
import { MENU_BELOW_END } from '../../../../utils/menu-positions.util';
import { DurationPipe } from '../../../shared/format/duration.pipe';
import { dateOfKey, mondayOf, workoutStatus } from '../plan-status';
import { PlanWorkoutCardComponent } from '../plan-workout-card/plan-workout-card.component';
import {
  PlanWeekEditFormComponent,
  WeekMeta,
} from '../plan-week-edit-form/plan-week-edit-form.component';
import { PLAN_DAYS, weekTotals, WeekTotals, WorkoutSlot } from '../plan-editing';

import { IconComponent } from '../../../shared/icon/icon.component';
import { CountKeyPipe } from '../../../shared/format/count-key.pipe';

/** Where a dragged workout landed. */
export interface WorkoutDrop {
  from: WorkoutSlot;
  to: { weekNumber: number; day: DayOfWeek; index: number };
}

export type WeekAction = 'duplicate' | 'copyToFollowing' | 'clear' | 'remove';

/** A workout of the plan the athlete wants to see, with its calendar entry once it has one. */
export interface OpenedWorkout {
  trainingId: string;
  scheduled: ScheduledWorkout | null;
}

/**
 * One week of a training plan: a header that folds it, with planned volume and week actions, and
 * seven day slots whose workouts can be dragged to any other day of the plan (the page wraps all
 * weeks in a cdkDropListGroup). Emits intents; the page owns and saves the plan.
 */
@Component({
  selector: 'app-plan-week-row',
  standalone: true,
  imports: [
    CountKeyPipe,
    IconComponent,
    CommonModule,
    TranslatePipe,
    DragDropModule,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DurationPipe,
    PlanWeekEditFormComponent,
    PlanWorkoutCardComponent,
  ],
  templateUrl: './plan-week-row.component.html',
  styleUrl: './plan-week-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanWeekRowComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);

  @Input({ required: true }) week!: PlanWeek;
  @Input({ required: true }) trainingMap = new Map<string, Training>();
  /** Names, times and load come from the library. */
  @Input() library: LoadPhase = 'ready';
  @Input() startDate: string | null = null;
  @Input() editable = false;
  @Input() isCurrent = false;
  /** The week a paused plan stopped in. */
  @Input() isStopped = false;
  @Input() open = true;
  /** The athlete's own calendar entries of this plan, to say what became of each workout. */
  @Input() schedule: ScheduledWorkout[] = [];
  @Input() canRemove = true;
  @Input() isLast = false;

  @Output() toggled = new EventEmitter<void>();
  @Output() opened = new EventEmitter<OpenedWorkout>();
  @Output() addWorkout = new EventEmitter<DayOfWeek>();
  @Output() editWorkout = new EventEmitter<WorkoutSlot>();
  @Output() removeWorkout = new EventEmitter<WorkoutSlot>();
  /** Moved by one day from the menu, for those who do not drag. */
  @Output() shifted = new EventEmitter<{ slot: WorkoutSlot; delta: -1 | 1 }>();
  @Output() moved = new EventEmitter<WorkoutDrop>();
  @Output() action = new EventEmitter<WeekAction>();
  @Output() metaChange = new EventEmitter<WeekMeta>();

  readonly DAYS = PLAN_DAYS;
  readonly menuPositions = MENU_BELOW_END;
  private readonly today = toDateKey(new Date());
  editingMeta = false;

  get plannedTotals(): WeekTotals {
    return weekTotals(this.week, this.trainingMap);
  }

  dayOf(day: DayOfWeek): PlanDay | undefined {
    return this.week.days.find((d) => d.dayOfWeek === day);
  }

  training(id: string): Training | undefined {
    return this.trainingMap.get(id);
  }

  /** The calendar entry of a planned workout, if the athlete has one. */
  entry(day: PlanDay | undefined, trainingId: string): ScheduledWorkout | null {
    const ids = day?.scheduledWorkoutIds;
    if (!ids?.length) return null;
    return this.schedule.find((w) => w.trainingId === trainingId && ids.includes(w.id)) ?? null;
  }

  status(entry: ScheduledWorkout | null): string | null {
    const status = entry && workoutStatus(entry, this.today);
    return status === 'PENDING' ? null : status;
  }

  /** Workouts done this week, once at least one is behind. */
  get finished(): { done: number; total: number } | null {
    const statuses = this.week.days.flatMap((d) =>
      d.trainingIds.map((id) => this.status(this.entry(d, id))),
    );
    return statuses.some(Boolean)
      ? { done: statuses.filter((s) => s === 'COMPLETED').length, total: statuses.length }
      : null;
  }

  dateOf(day: DayOfWeek): string {
    if (!this.startDate) return '';
    const date = dateOfKey(mondayOf(this.startDate));
    date.setDate(date.getDate() + (this.week.weekNumber - 1) * 7 + PLAN_DAYS.indexOf(day));
    return date.toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
  }

  onDrop(event: CdkDragDrop<{ weekNumber: number; day: DayOfWeek }, unknown, WorkoutSlot>): void {
    const target = event.container.data;
    const from = event.item.data;
    if (
      from.weekNumber === target.weekNumber &&
      from.day === target.day &&
      from.index === event.currentIndex
    ) {
      return;
    }
    this.moved.emit({ from, to: { ...target, index: event.currentIndex } });
  }

  slot(day: DayOfWeek, index: number): WorkoutSlot {
    return { weekNumber: this.week.weekNumber, day, index };
  }

  dropData(day: DayOfWeek): { weekNumber: number; day: DayOfWeek } {
    return { weekNumber: this.week.weekNumber, day };
  }

  runAction(action: WeekAction): void {
    this.action.emit(action);
  }

  startEditMeta(): void {
    this.editingMeta = true;
  }

  closeMeta(): void {
    if (!this.editingMeta) return;
    this.editingMeta = false;
    // The week's header is back in place of the form, and the focus with it.
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('.menu-trigger')?.focus(),
      { injector: this.injector },
    );
  }

  saveMeta(meta: WeekMeta): void {
    this.closeMeta();
    this.metaChange.emit(meta);
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    this.closeMeta();
  }
}
