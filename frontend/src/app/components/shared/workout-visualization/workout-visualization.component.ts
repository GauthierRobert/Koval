import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  Input,
  OnChanges,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';
import { hasDurationEstimate, Training } from '../../../models/training.model';
import { AuthService } from '../../../services/auth.service';
import { TrainingService } from '../../../services/training.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { FavoriteStarComponent } from '../favorite-star/favorite-star.component';
import { SportIconComponent } from '../sport-icon/sport-icon.component';
import { TrainingTagEditorComponent } from '../training-tag-editor/training-tag-editor.component';
import { WorkoutSheetService } from '../workout-sheet/workout-sheet.service';
import { WorkoutSheetSetsComponent } from '../workout-sheet/workout-sheet-sets/workout-sheet-sets.component';
import { WorkoutSheetSummaryComponent } from '../workout-sheet/workout-sheet-summary/workout-sheet-summary.component';
import { WorkoutActionsComponent } from './workout-actions/workout-actions.component';
import { WorkoutChartBarComponent } from './workout-chart-bar/workout-chart-bar.component';
import { WorkoutCompactStatsComponent } from './workout-compact-stats/workout-compact-stats.component';
import { WorkoutProfileCardComponent } from './workout-profile-card/workout-profile-card.component';
import { WorkoutStatsService, WorkoutVizStats } from './workout-stats.service';
import { sportColor } from '../../../utils/sport-color.util';
import { trainingTypeColorFor } from './workout-visualization.utils';

/** One workout: what it is and what to do with it, its chart, and its steps. */
@Component({
  selector: 'app-workout-visualization',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    WorkoutActionsComponent,
    WorkoutProfileCardComponent,
    WorkoutCompactStatsComponent,
    WorkoutSheetSummaryComponent,
    WorkoutSheetSetsComponent,
    WorkoutChartBarComponent,
    FavoriteStarComponent,
    SportIconComponent,
    TrainingTagEditorComponent,
  ],
  templateUrl: './workout-visualization.component.html',
  styleUrl: './workout-visualization.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutVisualizationComponent implements OnChanges {
  @Input() training: Training | null = null;
  /** Chart and figures only, for a narrow column. */
  @Input() compact = false;

  private trainingService = inject(TrainingService);
  private cdr = inject(ChangeDetectorRef);
  private authService = inject(AuthService);
  private zoneService = inject(ZoneService);
  private statsService = inject(WorkoutStatsService);
  private sheetService = inject(WorkoutSheetService);
  private destroyRef = inject(DestroyRef);

  private readonly training$ = new BehaviorSubject<Training | null>(null);
  readonly user$ = this.authService.user$;

  /** Zone system referenced by the training (null when none or when loading fails). */
  readonly zoneSystem$: Observable<ZoneSystem | null> = this.training$.pipe(
    map((t) => t?.zoneSystemId ?? null),
    distinctUntilChanged(),
    switchMap((id) =>
      id
        ? this.zoneService
            .getZoneSystemById(id)
            // HTTP errors are surfaced by the error interceptor; fall back to default zones.
            .pipe(catchError(() => of(null)))
        : of(null),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly stats$: Observable<WorkoutVizStats | null> = combineLatest([
    this.training$,
    this.zoneSystem$,
  ]).pipe(
    map(([training, zoneSystem]) =>
      training ? this.statsService.stats(training, zoneSystem) : null,
    ),
  );

  /** Sport-aware read model: headline numbers, split bar and set sheet. */
  readonly sheet$ = this.sheetService.sheetFor$(this.training$, this.zoneSystem$);

  /** Nolio sync status returned by the last push (null: read it from the training input). */
  readonly nolioStatus = signal<Pick<Training, 'nolioSyncStatus' | 'nolioSyncError'> | null>(null);

  ngOnChanges(): void {
    this.training$.next(this.training);
    this.nolioStatus.set(null);
  }

  isOwner(): boolean {
    const user = this.authService.currentUser;
    return !!user && !!this.training && this.training.createdBy === user.id;
  }

  /** Rides and runs split by zone (shown under the chart); swims by stroke and bricks by leg. */
  splitByZone(): boolean {
    const sport = this.training?.sportType;
    return sport !== 'SWIMMING' && sport !== 'BRICK';
  }

  onToggleFavorite(): void {
    if (!this.training?.id) return;
    this.trainingService
      .toggleFavorite(this.training.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }

  onTagsChange(tags: string[]): void {
    if (!this.training?.id) return;
    this.trainingService
      .updateTrainingTags(this.training.id, tags)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // Not saved (the error interceptor says so): show the tags the workout really has.
        error: () => {
          if (!this.training) return;
          this.training = { ...this.training, tags: [...(this.training.tags ?? [])] };
          this.cdr.markForCheck();
        },
      });
  }

  onNolioPushed(updated: Training): void {
    if (!this.training) return;
    const { nolioWorkoutId, nolioSyncStatus, nolioLastSyncedAt, nolioSyncError } = updated;
    Object.assign(this.training, {
      nolioWorkoutId,
      nolioSyncStatus,
      nolioLastSyncedAt,
      nolioSyncError,
    });
    this.nolioStatus.set({ nolioSyncStatus, nolioSyncError });
  }

  isDurationEstimated(): boolean {
    return this.training ? hasDurationEstimate(this.training) : false;
  }

  getSportColor(): string {
    return sportColor(this.training?.sportType);
  }

  getTrainingTypeColor(): string {
    return trainingTypeColorFor(this.training);
  }
}
