import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { catchError, distinctUntilChanged, map, startWith, switchMap } from 'rxjs/operators';
import { pageShowsFailure } from '../../../interceptors/error.interceptor';
import { Training } from '../../../models/training.model';
import { AuthService } from '../../../services/auth.service';
import { TrainingService } from '../../../services/training.service';
import { SportIconComponent } from '../sport-icon/sport-icon.component';
import { WorkoutChartBarComponent } from '../workout-visualization/workout-chart-bar/workout-chart-bar.component';

/**
 * The profile of a library workout, drawn small. The library holds summaries, so the blocks are
 * fetched (and cached) here: render it on viewport. Without blocks, the sport's icon stands in.
 */
@Component({
  selector: 'app-workout-shot',
  imports: [AsyncPipe, SportIconComponent, WorkoutChartBarComponent],
  template: `
    @let w = (workout$ | async) ?? training();
    @if (w.blocks?.length) {
      <app-workout-chart-bar
        [blocks]="w.blocks!"
        [training]="w"
        [sportType]="w.sportType"
        [ftp]="(ftp$ | async) ?? 0"
        [compact]="true"
      />
    } @else {
      <app-sport-icon [sport]="w.sportType" [size]="32" />
    }
  `,
  styles: `
    :host {
      display: flex;
      height: 100%;
    }

    app-workout-chart-bar {
      display: block;
      flex: 1;
      min-width: 0;
      height: 100%;
    }

    app-sport-icon {
      margin: auto;
      opacity: 0.6;
    }
  `,
  host: { class: 'workout-profile--mini workout-profile--bare', 'aria-hidden': 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutShotComponent {
  private readonly trainings = inject(TrainingService);

  readonly training = input.required<Training>();

  readonly workout$ = toObservable(this.training).pipe(
    distinctUntilChanged(),
    switchMap((t) =>
      this.trainings.getTrainingById(t.id, pageShowsFailure()).pipe(
        catchError(() => of(t)), // the card is whole without its drawing
        startWith(t),
      ),
    ),
  );
  readonly ftp$ = inject(AuthService).user$.pipe(map((user) => user?.ftp ?? 0));
}
