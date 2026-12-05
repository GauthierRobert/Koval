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
  PacingPlanResponse,
  PacingService,
} from '../../../services/pacing.service';
import { Race, RaceService, SimulationRequest } from '../../../services/race.service';
import { GpxUploadZoneComponent } from './gpx-upload-zone/gpx-upload-zone.component';
import { DisciplineSelectorComponent } from './discipline-selector/discipline-selector.component';
import { PacingResultsComponent } from './pacing-results/pacing-results.component';
import { PacingSettingsModalComponent } from './pacing-settings-modal/pacing-settings-modal.component';
import { PacingAthleteFieldsComponent } from './pacing-athlete-fields/pacing-athlete-fields.component';
import { PacingStrategyFieldsComponent } from './pacing-strategy-fields/pacing-strategy-fields.component';
import { GpxCourse } from './gpx-course.util';
import {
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
  ],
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

  // Form model. Courses are kept per leg, so switching Bike → Triathlon keeps the bike file.
  discipline = 'TRIATHLON';
  bikeCourse: GpxCourse | null = null;
  runCourse: GpxCourse | null = null;
  bikeLoops = 1;
  runLoops = 1;
  profile: AthleteProfile = {
    // TODO: Re-enable fatigue resistance once backend integrates it
    fatigueResistance: 0.5,
    nutritionPreference: 'MIXED',
    bikeType: 'ROAD_AERO',
  };
  targetPowerPct: number | null = null;
  targetPacePct: number | null = null;
  showSettingsModal = false;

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
