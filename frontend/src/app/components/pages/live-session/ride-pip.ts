import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { interval } from 'rxjs';
import { filter, switchMap, take } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { BluetoothService } from '../../../services/bluetooth.service';
import { PipService } from '../../../services/pip.service';
import { TrainingService } from '../../../services/training.service';
import { WorkoutExecutionService } from '../../../services/workout-execution.service';
import { buildPipData, PipData } from './live-pip';

/**
 * The ride in a picture-in-picture window: its play, pause and stop buttons drive the ride and
 * its picture is redrawn every second. Create it in an injection context (a field of the page).
 */
export class RidePip {
  private readonly pip = inject(PipService);
  private readonly execution = inject(WorkoutExecutionService);
  private readonly bluetooth = inject(BluetoothService);
  private readonly auth = inject(AuthService);
  private readonly trainingService = inject(TrainingService);
  private readonly translate = inject(TranslateService);
  readonly active = signal(false);

  /** `onStop`: the window's stop button was pressed. */
  constructor(onStop: () => void) {
    const keep = takeUntilDestroyed<void>();
    this.pip.onPlay.pipe(keep).subscribe(() => this.execution.resumeWorkout());
    this.pip.onPause.pipe(keep).subscribe(() => this.execution.pauseWorkout());
    this.pip.onStop.pipe(keep).subscribe(onStop);
    interval(1000)
      .pipe(
        filter(() => this.active()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.pip.updateCanvas(this.data()));
  }

  async toggle(): Promise<void> {
    await this.pip.togglePip(this.data());
    this.active.set(this.pip.isPipActive);
  }

  close(): void {
    if (!this.active()) return;
    void this.pip.exitPip();
    this.active.set(false);
  }

  private data(): PipData {
    const ftp = this.auth.currentUser?.ftp || this.trainingService.currentFtp;
    const finish = this.translate.instant('LIVE_SESSION.PIP_FINISH');
    return buildPipData(this.execution.currentState, this.bluetooth.currentMetrics, ftp, finish);
  }
}

/** `?demo=1`: rides the first cycling workout of the library (promo capture, smoke tests). */
export function startDemoRide(destroyRef: DestroyRef): void {
  const trainingService = inject(TrainingService);
  const execution = inject(WorkoutExecutionService);
  if (execution.currentState.training) return;
  trainingService.loadTrainings();
  trainingService.trainings$
    .pipe(
      filter((list) => list.length > 0),
      take(1),
      // The library holds summaries only: fetch the full workout (blocks) to ride it.
      switchMap((list) =>
        trainingService.getTrainingById(
          (list.find((t) => t.sportType === 'CYCLING') ?? list[0]).id,
        ),
      ),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((training) => execution.startWorkout(training));
}
