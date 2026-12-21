import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, from, of } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  mergeMap,
  scan,
  startWith,
  switchMap,
} from 'rxjs/operators';
import { AuthService } from '../../../../services/auth.service';
import { TrainingFilterService } from '../../../../services/training-filter.service';
import { TrainingService } from '../../../../services/training.service';
import { Training } from '../../../../models/training.model';
import { sportMeta } from '../../../../models/sport.registry';
import { formatTrainingDuration } from '../../../shared/format/format.utils';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { WorkoutChartBarComponent } from '../../../shared/workout-visualization/workout-chart-bar/workout-chart-bar.component';

/** Cards drawn at once: the list beside the gallery holds the whole library. */
const GALLERY_SIZE = 12;
/** The list holds summaries: each profile needs its workout, fetched a few at a time and cached. */
const PARALLEL_LOADS = 4;

/** The library as pictures: the profile of each workout, shown while none is selected. */
@Component({
  selector: 'app-workout-gallery',
  standalone: true,
  imports: [
    AsyncPipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
    WorkoutChartBarComponent,
  ],
  templateUrl: './workout-gallery.component.html',
  styleUrl: './workout-gallery.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutGalleryComponent {
  private readonly trainingService = inject(TrainingService);

  readonly workouts$ = inject(TrainingFilterService).filteredTrainings$.pipe(
    map((list) => list.slice(0, GALLERY_SIZE)),
    distinctUntilChanged((a, b) => a.length === b.length && a.every((t, i) => t === b[i])),
    switchMap((list) => this.withProfiles(list)),
  );
  readonly ftp$ = inject(AuthService).user$.pipe(map((user) => user?.ftp ?? 0));

  /** The cards at once, then each one again with its blocks as they arrive. */
  private withProfiles(list: Training[]): Observable<Training[]> {
    return from(list).pipe(
      mergeMap(
        (t) => this.trainingService.getTrainingById(t.id).pipe(catchError(() => of(t))),
        PARALLEL_LOADS,
      ),
      scan((cards, full) => cards.map((t) => (t.id === full.id ? full : t)), list),
      startWith(list),
    );
  }

  duration(training: Training): string {
    return training.estimatedDurationSeconds
      ? formatTrainingDuration(training.estimatedDurationSeconds)
      : '';
  }

  sportColor(training: Training): string {
    return sportMeta(training.sportType).color;
  }

  sportLabelKey(training: Training): string {
    return sportMeta(training.sportType).labelKey;
  }
}
