import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { DAY_LABELS, DayOfWeek, PlanDay, PlanWeek } from '../../../../models/plan.model';
import { Training, TRAINING_TYPE_COLORS } from '../../../../models/training.model';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { PLAN_DAYS, weekTotals, WeekTotals, WorkoutSlot } from '../plan-editing';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Where a dragged workout landed. */
export interface WorkoutDrop {
  from: WorkoutSlot;
  to: { weekNumber: number; day: DayOfWeek; index: number };
}

export type WeekAction = 'duplicate' | 'copyToFollowing' | 'clear' | 'remove';

/**
 * One week of a training plan: header with planned volume and week actions, and seven day
 * slots whose workouts can be dragged to any other day of the plan (the page wraps all weeks
 * in a cdkDropListGroup). Emits intents; the page owns and saves the plan.
 */
@Component({
  selector: 'app-plan-week-row',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    DragDropModule,
    SportIconComponent,
  ],
  templateUrl: './plan-week-row.component.html',
  styleUrl: './plan-week-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanWeekRowComponent {
  private host = inject(ElementRef<HTMLElement>);

  @Input({ required: true }) week!: PlanWeek;
  @Input({ required: true }) trainingMap = new Map<string, Training>();
  @Input() startDate: string | null = null;
  @Input() editable = false;
  @Input() isCurrent = false;
  @Input() canRemove = true;
  @Input() isLast = false;
  /** Largest planned TSS among all weeks, to scale the load bar. */
  @Input() maxTss = 0;

  @Output() addWorkout = new EventEmitter<DayOfWeek>();
  @Output() editWorkout = new EventEmitter<WorkoutSlot>();
  @Output() removeWorkout = new EventEmitter<WorkoutSlot>();
  @Output() moved = new EventEmitter<WorkoutDrop>();
  @Output() action = new EventEmitter<WeekAction>();
  @Output() metaChange = new EventEmitter<{ label?: string; targetTss?: number }>();

  readonly DAYS = PLAN_DAYS;
  readonly DAY_LABELS = DAY_LABELS;
  menuOpen = false;
  editingMeta = false;
  editLabel = '';
  editTss: number | null = null;

  get plannedTotals(): WeekTotals {
    return weekTotals(this.week, this.trainingMap);
  }

  dayOf(day: DayOfWeek): PlanDay | undefined {
    return this.week.days.find((d) => d.dayOfWeek === day);
  }

  training(id: string): Training | undefined {
    return this.trainingMap.get(id);
  }

  typeColor(t: Training | undefined): string {
    return t?.trainingType ? TRAINING_TYPE_COLORS[t.trainingType] : 'var(--text-dim)';
  }

  dateOf(day: DayOfWeek): string {
    if (!this.startDate) return '';
    const date = new Date(this.startDate);
    date.setDate(date.getDate() + (this.week.weekNumber - 1) * 7 + PLAN_DAYS.indexOf(day));
    return date.toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
  }

  formatDuration(sec: number | undefined): string {
    if (!sec) return '';
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m}min`;
  }

  loadPercent(tss: number): number {
    return this.maxTss > 0 ? Math.min(100, (tss / this.maxTss) * 100) : 0;
  }

  /** Share of the week's target TSS covered by its planned workouts. */
  targetPercent(tss: number): number {
    return this.week.targetTss ? Math.round((tss / this.week.targetTss) * 100) : 0;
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
    this.menuOpen = false;
    this.action.emit(action);
  }

  startEditMeta(): void {
    this.menuOpen = false;
    this.editingMeta = true;
    this.editLabel = this.week.label ?? '';
    this.editTss = this.week.targetTss ?? null;
  }

  saveMeta(): void {
    this.editingMeta = false;
    this.metaChange.emit({
      label: this.editLabel.trim() || undefined,
      targetTss: this.editTss ?? undefined,
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (
      this.menuOpen &&
      !this.host.nativeElement.querySelector('.week-menu')?.contains(event.target as Node)
    ) {
      this.menuOpen = false;
    }
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    this.menuOpen = false;
    this.editingMeta = false;
  }
}
