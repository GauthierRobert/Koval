import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, catchError, filter, Observable, of, shareReplay, switchMap } from 'rxjs';
import {
  AthleteProfile,
  PacingContext,
  PacingPlanResponse,
  PacingService,
} from '../../../services/pacing.service';
import {
  defaultPlanLabel,
  SavedPacingPlan,
  SavePacingPlanRequest,
} from '../../../services/pacing-plans.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { LinkedRaceStore } from './linked-race.store';
import { PacingSavedPlanStore } from './pacing-saved-plan.store';
import { SavedPacingPlansComponent } from './saved-pacing-plans/saved-pacing-plans.component';
import { planTitle } from './pacing-results/pacing-results.facts';
import { Race, RaceService, SimulationRequest } from '../../../services/race.service';
import { GpxUploadZoneComponent } from './gpx-upload-zone/gpx-upload-zone.component';
import { DisciplineSelectorComponent } from './discipline-selector/discipline-selector.component';
import { PacingResultsComponent } from './pacing-results/pacing-results.component';
import { PacingSettingsModalComponent } from './pacing-settings-modal/pacing-settings-modal.component';
import { PacingAthleteFieldsComponent } from './pacing-athlete-fields/pacing-athlete-fields.component';
import { PacingStrategyFieldsComponent } from './pacing-strategy-fields/pacing-strategy-fields.component';
import { GpxCourse } from './gpx-course.util';
import {
  applyContextDefaults,
  disciplineFromRaceSport,
  needsBike,
  needsRun,
  percentOf,
  withTargets,
} from './pacing-page.helpers';
import { generateBlockedReason, PacingInputs, sameInputs } from './pacing-inputs';

@Component({
  selector: 'app-pacing-page',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    LoadErrorComponent,
    GpxUploadZoneComponent,
    DisciplineSelectorComponent,
    PacingAthleteFieldsComponent,
    PacingStrategyFieldsComponent,
    PacingResultsComponent,
    PacingSettingsModalComponent,
    SavedPacingPlansComponent,
  ],
  providers: [PacingSavedPlanStore, LinkedRaceStore],
  templateUrl: './pacing-page.component.html',
  styleUrl: './pacing-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingPageComponent implements OnInit {
  private pacingService = inject(PacingService);
  private raceService = inject(RaceService);
  private linkedRace = inject(LinkedRaceStore);
  private route = inject(ActivatedRoute);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private savedStore = inject(PacingSavedPlanStore);
  private toasts = inject(ErrorToastService);

  readonly pacingPlan$ = this.pacingService.pacingPlan$;
  readonly loading$ = this.pacingService.loading$;

  readonly linkedRace$ = this.linkedRace.race$;
  readonly linkedRaceStatus$ = this.linkedRace.status$;
  private linkedGoalId: string | null = null;

  /** Where the fatigue-resistance and wind defaults come from (FRI, race-day forecast). */
  readonly context$: Observable<PacingContext | null> = this.linkedRace.context$.pipe(
    filter(({ status }) => status !== 'loading'),
    switchMap(({ race }) =>
      this.pacingService.getContext(race?.id).pipe(catchError(() => of(null))),
    ),
    shareReplay({ bufferSize: 1, refCount: false }),
  );
  readonly savedPlans$ = this.savedStore.plans$;
  readonly savedPlansFailed$ = this.savedStore.plansFailed$;
  readonly savedId$ = this.savedStore.savedId$;
  readonly busyId$ = this.savedStore.busyId$;

  // Form model. Courses are kept per leg, so switching Bike → Triathlon keeps the bike file.
  readonly discipline = signal('TRIATHLON');
  bikeCourse: GpxCourse | null = null;
  runCourse: GpxCourse | null = null;
  readonly bikeLoops = signal(1);
  readonly runLoops = signal(1);
  // Fatigue resistance and wind are filled from the pacing context (FRI, race-day forecast).
  readonly profile = signal<AthleteProfile>({
    nutritionPreference: 'MIXED',
    bikeType: 'ROAD_AERO',
  });
  targetPowerPct: number | null = null;
  targetPacePct: number | null = null;
  /** The inputs of the plan on screen while its settings are open: Cancel goes back to them. */
  private inputsBefore: PacingInputs | null = null;
  showSettingsModal = false;
  /** Label of the saved plan being shown, used as its title. */
  readonly openedLabel = signal<string | null>(null);

  private errorSubject = new BehaviorSubject<string | null>(null);
  readonly localError$ = this.errorSubject.asObservable();

  readonly needsBike = needsBike;
  readonly needsRun = needsRun;

  ngOnInit(): void {
    // Opened for a race: not the plan left on screen for another one.
    if (this.route.snapshot.queryParamMap.has('raceId')) this.pacingService.clearPlan();

    // Seed the (user-editable) form model with the athlete's defaults.
    this.pacingService
      .getDefaults()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (defaults) => {
          this.profile.set({ ...this.profile(), ...defaults });
        },
        error: () => undefined, // defaults unavailable: the athlete fills the fields
      });

    // Fatigue resistance from the FRI and race-day wind, only into fields the athlete left empty.
    this.context$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((context) => {
      if (!context) return;
      this.profile.set(applyContextDefaults(this.profile(), context));
    });

    this.savedStore.loadList();

    // Seed discipline / swim distance from the linked race; the race itself renders via linkedRace$.
    this.linkedRace.context$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ race, goalId }) => {
        if (!race) return;
        this.linkedGoalId = goalId;
        this.discipline.set(disciplineFromRaceSport(race.sport) ?? this.discipline());
        if (race.swimDistanceM)
          this.profile.set({ ...this.profile(), swimDistanceM: race.swimDistanceM });
      });
  }

  onBikeTypeChange(value: string): void {
    this.profile.set({ ...this.profile(), bikeType: value as AthleteProfile['bikeType'] });
  }

  onCourseSelected(leg: 'bike' | 'run', course: GpxCourse): void {
    if (leg === 'bike') this.bikeCourse = course;
    else this.runCourse = course;
    this.errorSubject.next(null);
  }

  blockedReason(linkedRace: Race | null): string | null {
    return generateBlockedReason({ ...this.inputs(), linkedRace }, this.translate);
  }

  /** Course file names in leg order, used for the results title. */
  courseNames(): string[] {
    return [
      needsBike(this.discipline()) ? this.bikeCourse?.name : undefined,
      needsRun(this.discipline()) ? this.runCourse?.name : undefined,
    ].filter((n): n is string => !!n);
  }

  generate(linkedRace: Race | null): void {
    this.runPlanGeneration(linkedRace, { saveRequest: true });
  }

  /** The dialog stays open until the new plan is there, so a failure is said in it. */
  regenerate(linkedRace: Race | null): void {
    this.runPlanGeneration(linkedRace, { saveRequest: false });
  }

  openSettings(): void {
    this.errorSubject.next(null);
    this.inputsBefore = this.inputs();
    this.showSettingsModal = true;
  }

  settingsChanged(): boolean {
    return !!this.inputsBefore && !sameInputs(this.inputs(), this.inputsBefore);
  }

  /** Closed without a new plan: the plan on screen keeps the inputs it was made from. */
  cancelSettings(): void {
    if (this.inputsBefore) this.restoreInputs(this.inputsBefore);
    this.errorSubject.next(null);
    this.closeSettings();
  }

  private closeSettings(): void {
    this.inputsBefore = null;
    this.showSettingsModal = false;
  }

  private inputs(): PacingInputs {
    return {
      discipline: this.discipline(),
      profile: this.profile(),
      bikeCourse: this.bikeCourse,
      runCourse: this.runCourse,
      bikeLoops: this.bikeLoops(),
      runLoops: this.runLoops(),
      targetPowerPct: this.targetPowerPct,
      targetPacePct: this.targetPacePct,
    };
  }

  private restoreInputs(inputs: PacingInputs): void {
    this.discipline.set(inputs.discipline);
    this.profile.set(inputs.profile);
    this.bikeCourse = inputs.bikeCourse;
    this.runCourse = inputs.runCourse;
    this.bikeLoops.set(inputs.bikeLoops);
    this.runLoops.set(inputs.runLoops);
    this.targetPowerPct = inputs.targetPowerPct;
    this.targetPacePct = inputs.targetPacePct;
  }

  retryRace(): void {
    this.linkedRace.retry();
  }

  retrySavedPlans(): void {
    this.savedStore.loadList();
  }

  clearPlan(): void {
    // Keep courses and inputs: "New plan" usually means "try other numbers".
    this.pacingService.clearPlan();
    this.savedStore.markUnsaved();
  }

  savePlan(plan: PacingPlanResponse, linkedRace: Race | null): void {
    this.savedStore.save(this.saveRequest(plan, linkedRace));
  }

  exportCsv(plan: PacingPlanResponse, linkedRace: Race | null): void {
    this.savedStore.exportCsv(this.saveRequest(plan, linkedRace));
  }

  /** Reopens a saved plan with the inputs it was generated from. */
  openSaved(id: string): void {
    this.savedStore
      .open(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.discipline.set(saved.discipline);
          this.openedLabel.set(saved.label);
          this.profile.set({ ...this.profile(), ...saved.athleteProfile });
          this.bikeLoops.set(saved.bikeLoops);
          this.runLoops.set(saved.runLoops);
          // Targets of the plan being opened, not of the one filled in before.
          const { ftp, thresholdPaceSec, targetPowerWatts, targetPaceSecPerKm } =
            saved.athleteProfile ?? {};
          this.targetPowerPct = percentOf(targetPowerWatts, ftp);
          this.targetPacePct = percentOf(targetPaceSecPerKm, thresholdPaceSec);
        },
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  removeSaved(plan: SavedPacingPlan): void {
    void this.savedStore.remove(plan);
  }

  private saveRequest(plan: PacingPlanResponse, linkedRace: Race | null): SavePacingPlanRequest {
    const title = planTitle(linkedRace?.title ?? null, this.courseNames());
    return {
      label: defaultPlanLabel(
        title,
        this.translate.instant('PACING.DISCIPLINE_' + this.discipline()),
        this.translate.instant('PACING.SAVED.DEFAULT_LABEL'),
      ),
      raceId: linkedRace?.id,
      goalId: this.linkedGoalId ?? undefined,
      discipline: this.discipline(),
      athleteProfile: this.profile(),
      bikeLoops: this.bikeLoops(),
      runLoops: this.runLoops(),
      plan,
    };
  }

  private runPlanGeneration(linkedRace: Race | null, opts: { saveRequest: boolean }): void {
    if (this.blockedReason(linkedRace)) return;
    this.errorSubject.next(null);
    this.profile.set(withTargets(this.profile(), this.targetPowerPct, this.targetPacePct));

    const bike = needsBike(this.discipline());
    const run = needsRun(this.discipline());
    const source$: Observable<PacingPlanResponse> = linkedRace
      ? this.pacingService.generateFromRace(
          linkedRace.id,
          this.profile(),
          this.discipline(),
          this.bikeLoops(),
          this.runLoops(),
        )
      : this.pacingService.generatePacingPlan(
          null,
          bike ? (this.bikeCourse?.file ?? null) : null,
          run ? (this.runCourse?.file ?? null) : null,
          this.profile(),
          this.discipline(),
          bike ? this.bikeLoops() : 1,
          run ? this.runLoops() : 1,
        );

    source$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.savedStore.markUnsaved();
        this.openedLabel.set(null);
        this.closeSettings();
        if (opts.saveRequest && linkedRace) this.saveSimulationRequest(linkedRace);
      },
      error: (error: unknown) => {
        const message = failureMessage(error, this.translate);
        this.toasts.dismissMessage(message);
        this.errorSubject.next(message);
      },
    });
  }

  private saveSimulationRequest(linkedRace: Race): void {
    const req: SimulationRequest = {
      raceId: linkedRace.id,
      goalId: this.linkedGoalId ?? undefined,
      discipline: this.discipline(),
      athleteProfile: this.profile(),
      bikeLoops: this.bikeLoops(),
      runLoops: this.runLoops(),
      label: `${this.discipline()} - ${linkedRace.title}`,
    };
    this.raceService
      .saveSimulationRequest(req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }
}
