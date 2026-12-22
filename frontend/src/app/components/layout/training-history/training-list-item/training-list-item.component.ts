import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  HostBinding,
  inject,
  Input,
  Output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { formatDuration } from '../../../shared/format/format.utils';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { FavoriteStarComponent } from '../../../shared/favorite-star/favorite-star.component';
import { WorkoutShotComponent } from '../../../shared/workout-shot/workout-shot.component';
import { TrainingService } from '../../../../services/training.service';
import { DurationEstimationService } from '../../../../services/duration-estimation.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import {
  hasDurationEstimate,
  Training,
  TRAINING_TYPE_COLORS,
} from '../../../../models/training.model';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Max inline tags on a row; the surplus shows as "+N". */
const MAX_INLINE_TAGS = 2;

/** One workout row of the library list: a link to its detail, plus owner actions. */
@Component({
  selector: 'li[app-training-list-item]',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
    FavoriteStarComponent,
    WorkoutShotComponent,
  ],
  templateUrl: './training-list-item.component.html',
  styleUrl: './training-list-item.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingListItemComponent {
  private trainingService = inject(TrainingService);
  private durationService = inject(DurationEstimationService);
  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  @Input({ required: true }) training!: Training;
  @Input() @HostBinding('class.selected') selected = false;
  /** Edit / duplicate / delete / favorite — only on the user's own workouts. */
  @Input() showActions = false;
  /** Room for more than a name: also shows the profile, the load and the description. */
  @Input() @HostBinding('class.detailed') detailed = false;
  @Output() opened = new EventEmitter<void>();

  @HostBinding('class.is-favorite') get isFavorite(): boolean {
    return !!this.training?.favorite;
  }

  duration(): string {
    const t = this.training;
    // Library rows are summaries (no blocks): rely on the server estimate first.
    const totalSec =
      t.estimatedDurationSeconds ||
      (t.blocks ?? []).reduce(
        (sum, b) => sum + this.durationService.estimateDuration(b, t, null),
        0,
      );
    return totalSec === 0 ? '' : formatDuration(totalSec);
  }

  durationEstimated(): boolean {
    return hasDurationEstimate(this.training);
  }

  typeColor(): string {
    const type = this.training.trainingType;
    return (type && TRAINING_TYPE_COLORS[type]) || 'var(--text-muted)';
  }

  visibleTags(): string[] {
    return (this.training.tags ?? []).slice(0, MAX_INLINE_TAGS);
  }

  extraTagCount(): number {
    return Math.max(0, (this.training.tags?.length ?? 0) - MAX_INLINE_TAGS);
  }

  onEdit(event: Event): void {
    event.stopPropagation();
    this.router.navigate(['/trainings', this.training.id, 'edit']);
  }

  onDuplicate(event: Event): void {
    event.stopPropagation();
    this.trainingService
      .duplicateTraining(this.training.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copy) => this.router.navigate(['/trainings', copy.id]),
        error: (err) => console.error('Failed to duplicate training', err),
      });
  }

  async onDelete(event: Event): Promise<void> {
    event.stopPropagation();
    const { id, title } = this.training;
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE_TITLE'),
      message: this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE', { title }),
      confirmLabel: this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE_BTN'),
      danger: true,
    });
    if (!confirmed) return;
    const wasActive = this.route.snapshot.paramMap.get('id') === id;
    this.trainingService
      .deleteTraining(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (wasActive) this.router.navigate(['/trainings']);
        },
        // Not deleted: the workout stays in the list, the error interceptor says why.
        error: () => undefined,
      });
  }

  onToggleFavorite(event: Event): void {
    event.stopPropagation();
    this.trainingService
      .toggleFavorite(this.training.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => {} });
  }
}
