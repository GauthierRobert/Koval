import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';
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
  generateBlockedReason,
  needsBike,
  needsRun,
  withTargets,
} from './pacing-page.helpers';

@Component({
  selector: 'app-pacing-page',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    GpxUploadZoneComponent,
    DisciplineSelectorComponent,
    PacingAthleteFieldsComponent,
    PacingStrategyFieldsComponent,
    PacingResultsComponent,
    PacingSettingsModalComponent,
    SavedPacingPlansComponent,
  ],
  providers: [PacingSavedPlanStore],
  templateUrl: './pacing-page.component.html',
  styleUrl: './pacing-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingPageComponent implements OnInit {
  private pacingService = inject(PacingService);
  private raceService = inject(RaceService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private savedStore = inject(PacingSavedPlanStore);

  readonly pacingPlan$ = this.pacingService.pacingPlan$;
  readonly loading$ = this.pacingService.loading$;

  // Race pre-fill from query params (?raceId=…&goalId=…)
  private readonly linkedRaceContext$: Observable<{ race: Race | null; goalId: string | null }> =
    this.route.queryParamMap.pipe(
      map((params) => ({ raceId: params.get('raceId'), goalId: params.get('goalId') })),
      switchMap(({ raceId, goalId }) =>
        raceId
          ? this.raceService.getRace(raceId).pipe(
              map((race) => ({ race, goalId })),
              // HTTP errors are surfaced by the error interceptor; continue without a race.
              catchError(() => of({ race: null, goalId: null })),
            )
          : of({ race: null, goalId: null }),
      ),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

  /** Race the plan is generated for, when the page was opened from a race goal. */
  readonly linkedRace$: Observable<Race | null> = this.linkedRaceContext$.pipe(
    map((ctx) => ctx.race),
  );
  /** True while the race named in `?raceId=` is loading. */
  readonly linkedRaceLoading$: Observable<boolean> = this.route.queryParamMap.pipe(
    switchMap((params) =>
      params.get('raceId')
        ? this.linkedRaceContext$.pipe(
            map(() => false),
            startWith(true),
          )
        : of(false),
    ),
  );
  private linkedGoalId: string | null = null;

  /** Where the fatigue-resistance and wind defaults come from (FRI, race-day forecast). */
  readonly context$: Observable<PacingContext | null> = this.linkedRaceContext$.pipe(
    switchMap(({ race }) =>
      this.pacingService.getContext(race?.id).pipe(catchError(() => of(null))),
    ),
    shareReplay({ bufferSize: 1, refCount: false }),
  );
  readonly savedPlans$ = this.savedStore.plans$;
  readonly savedId$ = this.savedStore.savedId$;
  readonly busyId$ = this.savedStore.busyId$;

  // Form model. Courses are kept per leg, so switching Bike → Triathlon keeps the bike file.
  discipline = 'TRIATHLON';
  bikeCourse: GpxCourse | null = null;
  runCourse: GpxCourse | null = null;
  bikeLoops = 1;
  runLoops = 1;
  // Fatigue resistance and wind are filled from the pacing context (FRI, race-day forecast).
  profile: AthleteProfile = {
    nutritionPreference: 'MIXED',
    bikeType: 'ROAD_AERO',
  };
  targetPowerPct: number | null = null;
  targetPacePct: number | null = null;
  showSettingsModal = false;
  /** Label of the saved plan being shown, used as its title. */
  openedLabel: string | null = null;

  private errorSubject = new BehaviorSubject<string | null>(null);
  readonly localError$ = this.errorSubject.asObservable();

  readonly needsBike = needsBike;
  readonly needsRun = needsRun;

  ngOnInit(): void {
    // Seed the (user-editable) form model with the athlete's defaults.
    this.pacingService
      .getDefaults()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (defaults) => {
          this.profile = { ...this.profile, ...defaults };
          this.cdr.markForCheck();
        },
        error: () => undefined, // defaults unavailable: the athlete fills the fields
      });

    // Fatigue resistance from the FRI and race-day wind, only into fields the athlete left empty.
    this.context$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((context) => {
      if (!context) return;
      this.profile = applyContextDefaults(this.profile, context);
      this.cdr.markForCheck();
    });

    this.savedStore.loadList();

    // Seed discipline / swim distance from the linked race; the race itself renders via linkedRace$.
    this.linkedRaceContext$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ race, goalId }) => {
        if (!race) return;
        this.linkedGoalId = goalId;
        this.discipline = disciplineFromRaceSport(race.sport) ?? this.discipline;
        if (race.swimDistanceM)
          this.profile = { ...this.profile, swimDistanceM: race.swimDistanceM };
        this.cdr.markForCheck();
      });
  }

  onBikeTypeChange(value: string): void {
    this.profile = { ...this.profile, bikeType: value as AthleteProfile['bikeType'] };
  }

  onCourseSelected(leg: 'bike' | 'run', course: GpxCourse): void {
    if (leg === 'bike') this.bikeCourse = course;
    else this.runCourse = course;
    this.errorSubject.next(null);
  }

  blockedReason(linkedRace: Race | null): string | null {
    return generateBlockedReason(
      {
        discipline: this.discipline,
        linkedRace,
        bikeCourse: this.bikeCourse,
        runCourse: this.runCourse,
      },
      this.translate,
    );
  }

  /** Course file names in leg order, used for the results title. */
  courseNames(): string[] {
    return [
      needsBike(this.discipline) ? this.bikeCourse?.name : undefined,
      needsRun(this.discipline) ? this.runCourse?.name : undefined,
    ].filter((n): n is string => !!n);
  }

  generate(linkedRace: Race | null): void {
    this.runPlanGeneration(linkedRace, { saveRequest: true });
  }

  regenerate(linkedRace: Race | null): void {
    this.showSettingsModal = false;
    this.runPlanGeneration(linkedRace, { saveRequest: false });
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
          this.discipline = saved.discipline;
          this.openedLabel = saved.label;
          this.profile = { ...this.profile, ...saved.athleteProfile };
          this.bikeLoops = saved.bikeLoops;
          this.runLoops = saved.runLoops;
          this.cdr.markForCheck();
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
        this.translate.instant('PACING.DISCIPLINE_' + this.discipline),
        this.translate.instant('PACING.SAVED.DEFAULT_LABEL'),
      ),
      raceId: linkedRace?.id,
      goalId: this.linkedGoalId ?? undefined,
      discipline: this.discipline,
      athleteProfile: this.profile,
      bikeLoops: this.bikeLoops,
      runLoops: this.runLoops,
      plan,
    };
  }

  private runPlanGeneration(linkedRace: Race | null, opts: { saveRequest: boolean }): void {
    if (this.blockedReason(linkedRace)) {
      this.errorSubject.next(this.translate.instant('PACING.ERROR_UPLOAD_REQUIRED_FILES'));
      return;
    }
    this.errorSubject.next(null);
    this.profile = withTargets(this.profile, this.targetPowerPct, this.targetPacePct);

    const bike = needsBike(this.discipline);
    const run = needsRun(this.discipline);
    const source$: Observable<PacingPlanResponse> = linkedRace
      ? this.pacingService.generateFromRace(
          linkedRace.id,
          this.profile,
          this.discipline,
          this.bikeLoops,
          this.runLoops,
        )
      : this.pacingService.generatePacingPlan(
          null,
          bike ? (this.bikeCourse?.file ?? null) : null,
          run ? (this.runCourse?.file ?? null) : null,
          this.profile,
          this.discipline,
          bike ? this.bikeLoops : 1,
          run ? this.runLoops : 1,
        );

    source$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.savedStore.markUnsaved();
        this.openedLabel = null;
        this.cdr.markForCheck();
        if (opts.saveRequest && linkedRace) this.saveSimulationRequest(linkedRace);
      },
      error: (err) => {
        const msg =
          err.error?.error || err.message || this.translate.instant('PACING.ERROR_FAILED_GENERATE');
        this.errorSubject.next(msg);
      },
    });
  }

  private saveSimulationRequest(linkedRace: Race): void {
    const req: SimulationRequest = {
      raceId: linkedRace.id,
      goalId: this.linkedGoalId ?? undefined,
      discipline: this.discipline,
      athleteProfile: this.profile,
      bikeLoops: this.bikeLoops,
      runLoops: this.runLoops,
      label: `${this.discipline} - ${linkedRace.title}`,
    };
    this.raceService
      .saveSimulationRequest(req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }
}
