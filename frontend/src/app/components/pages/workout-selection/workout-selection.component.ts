import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { TrainingService } from '../../../services/training.service';
import { SILENT_ERRORS } from '../../../interceptors/error.interceptor';
import { Training } from '../../../models/training.model';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { WorkoutVisualizationComponent } from '../../shared/workout-visualization/workout-visualization.component';
import { TrainingHistoryComponent } from '../../layout/training-history/training-history.component';
import { CreateWithAiModalComponent } from '../../shared/create-with-ai-modal/create-with-ai-modal.component';
import { NotationImportModalComponent } from '../../shared/notation-import-modal/notation-import-modal.component';

import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { IconComponent } from '../../shared/icon/icon.component';

/**
 * Workout library. `/trainings` is the library alone (a full-width grid on desktop);
 * `/trainings/:id` shows the workout, with the library as a side panel on desktop.
 */
@Component({
  selector: 'app-workout-selection',
  standalone: true,
  imports: [
    EmptyStateComponent,
    IconComponent,
    LoadErrorComponent,
    CommonModule,
    TranslatePipe,
    WorkoutVisualizationComponent,
    RouterModule,
    TrainingHistoryComponent,
    CreateWithAiModalComponent,
    NotationImportModalComponent,
  ],
  templateUrl: './workout-selection.component.html',
  styleUrl: './workout-selection.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSelectionComponent implements OnInit {
  private trainingService = inject(TrainingService);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  showAiModal = false;
  showImportModal = false;

  /** The open workout could not be loaded, for another reason than being gone. */
  readonly openFailed = signal(false);
  private readonly reopen$ = new BehaviorSubject<void>(undefined);

  /**
   * The detail is driven by the `:id` URL segment; the device back button returns to the list.
   * Undefined while the workout loads, null when none is selected (or it failed to load).
   */
  selectedTraining$: Observable<Training | null | undefined> = combineLatest([
    this.route.paramMap.pipe(map((p) => p.get('id'))),
    this.reopen$,
  ]).pipe(
    switchMap(([id]) => (id ? this.open(id) : of(null))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** True when the URL is bare `/trainings` (no id). The library is then the whole page. */
  isListView$: Observable<boolean> = this.route.paramMap.pipe(map((p) => !p.has('id')));

  ngOnInit(): void {
    this.loadLibrary();
    this.trainingService.loadReceivedTrainings();

    // Keep the service-level selectedTraining in sync with the route param.
    // Components downstream (chart toolbar, edit-mode, etc.) still read it
    // via TrainingService while we phase out the BehaviorSubject pattern.
    this.selectedTraining$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((t) => {
      if (t !== undefined) this.trainingService.selectTraining(t);
    });
  }

  loadLibrary(): void {
    this.trainingService.loadTrainings({ silent: true });
  }

  private open(id: string): Observable<Training | null | undefined> {
    this.openFailed.set(false);
    return this.trainingService
      .getTrainingById(id, new HttpContext().set(SILENT_ERRORS, true))
      .pipe(
        catchError((err: HttpErrorResponse) => {
          this.openFailed.set(![403, 404].includes(err.status));
          return of(null);
        }),
        startWith(undefined),
      );
  }

  /** The connection may be back: load the workout, and the library next to it, again. */
  retryOpen(): void {
    this.reopen$.next();
    this.loadLibrary();
  }

  /** The answer does not say which workout it is: the toast says where to look. */
  onAiCreated(): void {
    this.showAiModal = false;
    this.toast.show(this.translate.instant('CREATE_WITH_AI.WORKOUT_CREATED'), 'success');
    this.trainingService.loadTrainings({ silent: true });
  }

  /** Workouts imported from text: refresh the library so they show up in the list. */
  onBatchImported(): void {
    this.showImportModal = false;
    this.trainingService.loadTrainings({ silent: true });
  }
}
