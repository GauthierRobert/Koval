import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, startWith, switchMap } from 'rxjs';
import { SILENT_ERRORS } from '../../../interceptors/error.interceptor';
import { Training } from '../../../models/training.model';
import { AuthService } from '../../../services/auth.service';
import { TrainingService } from '../../../services/training.service';
import { ZoneSystem } from '../../../services/zone';
import { ZoneService } from '../../../services/zone.service';
import { WorkoutSheet } from '../workout-sheet/workout-sheet.model';
import { WorkoutSheetService } from '../workout-sheet/workout-sheet.service';

export interface WorkoutDetailState {
  /** `missing`: the workout was deleted from the library, only its place in the calendar is left. */
  status: 'loading' | 'ready' | 'failed' | 'missing';
  training: Training | null;
  /** Sport-aware read model of the training; null while loading or on error. */
  sheet: WorkoutSheet | null;
}

export const DETAIL_LOADING: WorkoutDetailState = {
  status: 'loading',
  training: null,
  sheet: null,
};

/** Reads a planned workout's content: the training, its zones and the sheet built from both. */
@Injectable({ providedIn: 'root' })
export class WorkoutDetailLoader {
  private readonly trainings = inject(TrainingService);
  private readonly zones = inject(ZoneService);
  private readonly sheets = inject(WorkoutSheetService);
  private readonly auth = inject(AuthService);

  load(id: string): Observable<WorkoutDetailState> {
    const context = new HttpContext().set(SILENT_ERRORS, true);
    return this.trainings.getTrainingById(id, context).pipe(
      switchMap((training) =>
        this.loadZoneSystem(training).pipe(
          map((zones): WorkoutDetailState => ({
            status: 'ready',
            training,
            sheet: this.sheets.build(training, zones, this.auth.currentUser),
          })),
        ),
      ),
      catchError((error: { status?: number }) =>
        of<WorkoutDetailState>({
          status: error.status === 404 ? 'missing' : 'failed',
          training: null,
          sheet: null,
        }),
      ),
      startWith(DETAIL_LOADING),
    );
  }

  /** Emits null first so the training renders immediately, then the loaded zone system. */
  private loadZoneSystem(training: Training | null): Observable<ZoneSystem | null> {
    if (!training?.zoneSystemId) return of(null);
    return this.zones.getZoneSystemById(training.zoneSystemId).pipe(
      // HTTP errors are surfaced by the error interceptor; fall back to default zones.
      catchError(() => of(null)),
      startWith<ZoneSystem | null>(null),
    );
  }
}
