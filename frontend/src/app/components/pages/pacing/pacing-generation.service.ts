import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { ErrorToastService } from '../../../services/error-toast.service';
import { PacingPlanResponse, PacingService } from '../../../services/pacing.service';
import { Race, RaceService } from '../../../services/race.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { PacingFormStore } from './pacing-form.store';

/** Asks for a pacing plan with what the form holds, one at a time. Provided by the pacing page. */
@Injectable()
export class PacingGeneration {
  private readonly form = inject(PacingFormStore);
  private readonly pacing = inject(PacingService);
  private readonly races = inject(RaceService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly errorSubject = new BehaviorSubject<string | null>(null);
  /** Why the last plan could not be made. */
  readonly error$ = this.errorSubject.asObservable();
  private running: Subscription | null = null;

  clearError(): void {
    this.errorSubject.next(null);
  }

  /** `done` runs once the plan is there; asking again while it is being made does nothing. */
  run(race: Race | null, done: () => void): void {
    if (this.running?.closed === false) return;
    this.clearError();
    this.form.resolveTargets();
    this.running = this.request(race)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: done,
        error: (error: unknown) => {
          const message = failureMessage(error, this.translate);
          this.toasts.dismissMessage(message);
          this.errorSubject.next(message);
        },
      });
  }

  /** Keeps the inputs of a race's plan, for the race page to use again. */
  remember(race: Race, goalId: string | null): void {
    this.races
      .saveSimulationRequest({
        raceId: race.id,
        goalId: goalId ?? undefined,
        discipline: this.form.discipline(),
        athleteProfile: this.form.profile(),
        bikeLoops: this.form.bikeLoops(),
        runLoops: this.form.runLoops(),
        label: `${this.form.discipline()} - ${race.title}`,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }

  private request(race: Race | null): Observable<PacingPlanResponse> {
    const { discipline, profile, bikeCourse, runCourse, bikeLoops, runLoops } = this.form.inputs();
    if (race) {
      return this.pacing.generateFromRace(race.id, profile, discipline, bikeLoops, runLoops);
    }
    const bike = this.form.needsBike();
    const run = this.form.needsRun();
    return this.pacing.generatePacingPlan(
      null,
      bike ? (bikeCourse?.file ?? null) : null,
      run ? (runCourse?.file ?? null) : null,
      profile,
      discipline,
      bike ? bikeLoops : 1,
      run ? runLoops : 1,
    );
  }
}
