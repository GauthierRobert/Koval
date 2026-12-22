import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingService } from '../../../services/training.service';
import { Training } from '../../../models/training.model';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { WorkoutVisualizationComponent } from '../../shared/workout-visualization/workout-visualization.component';
import { TrainingHistoryComponent } from '../../layout/training-history/training-history.component';
import { CreateWithAiModalComponent } from '../../shared/create-with-ai-modal/create-with-ai-modal.component';
import { NotationImportModalComponent } from '../../shared/notation-import-modal/notation-import-modal.component';

import { IconComponent } from '../../shared/icon/icon.component';
import { WorkoutGalleryComponent } from './workout-gallery/workout-gallery.component';

/**
 * Workout library: the library panel (search, filters, list) next to the selected workout.
 * Phones show one at a time — the list on `/trainings`, the detail on `/trainings/:id`.
 */
@Component({
  selector: 'app-workout-selection',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    TranslatePipe,
    WorkoutVisualizationComponent,
    RouterModule,
    TrainingHistoryComponent,
    CreateWithAiModalComponent,
    NotationImportModalComponent,
    WorkoutGalleryComponent,
  ],
  templateUrl: './workout-selection.component.html',
  styleUrl: './workout-selection.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSelectionComponent implements OnInit {
  private trainingService = inject(TrainingService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  showAiModal = false;
  showImportModal = false;

  /**
   * The detail is driven by the `:id` URL segment; the device back button returns to the list.
   * Undefined while the workout loads, null when none is selected (or it failed to load).
   */
  selectedTraining$: Observable<Training | null | undefined> = this.route.paramMap.pipe(
    map((p) => p.get('id')),
    switchMap((id) =>
      id
        ? this.trainingService.getTrainingById(id).pipe(
            catchError(() => of(null)),
            startWith(undefined),
          )
        : of(null),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** True when the URL is bare `/trainings` (no id). Used by CSS to flip the phone layout. */
  isListView$: Observable<boolean> = this.route.paramMap.pipe(map((p) => !p.has('id')));

  ngOnInit(): void {
    this.trainingService.loadTrainings();
    this.trainingService.loadReceivedTrainings();

    // Keep the service-level selectedTraining in sync with the route param.
    // Components downstream (chart toolbar, edit-mode, etc.) still read it
    // via TrainingService while we phase out the BehaviorSubject pattern.
    this.selectedTraining$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((t) => {
      if (t !== undefined) this.trainingService.selectTraining(t);
    });
  }

  onAiCreated(_result: { success: boolean; content?: string }): void {
    this.showAiModal = false;
    this.trainingService.loadTrainings();
  }

  /** Workouts imported from text: refresh the library so they show up in the list. */
  onBatchImported(): void {
    this.showImportModal = false;
    this.trainingService.loadTrainings();
  }
}
