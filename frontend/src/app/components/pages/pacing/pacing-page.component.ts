import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  distinctUntilChanged,
  filter,
  map,
  Observable,
  of,
  shareReplay,
  skip,
  Subscription,
  switchMap,
} from 'rxjs';
import { PacingContext, PacingPlanResponse, PacingService } from '../../../services/pacing.service';
import {
  defaultPlanLabel,
  SavedPacingPlan,
  SavePacingPlanRequest,
} from '../../../services/pacing-plans.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { LinkedRaceStore } from './linked-race.store';
import { PacingSavedPlanStore } from './pacing-saved-plan.store';
import { SavedPacingPlansComponent } from './saved-pacing-plans/saved-pacing-plans.component';
import { planTitle } from './pacing-results/pacing-results.facts';
import { Race, RaceService, SimulationRequest } from '../../../services/race.service';
import { PacingFormComponent } from './pacing-form/pacing-form.component';
import { PacingResultsComponent } from './pacing-results/pacing-results.component';
import { PacingSettingsModalComponent } from './pacing-settings-modal/pacing-settings-modal.component';
import { GpxCourse } from './gpx-course.util';
import { CourseLeg, PacingFormStore } from './pacing-form.store';
import { generateBlockedReason, PacingInputs, sameInputs } from './pacing-inputs';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';

@Component({
  selector: 'app-pacing-page',
  standalone: true,
  imports: [
    KeepFocusDirective,
    AsyncPipe,
    TranslatePipe,
    PacingFormComponent,
    PacingResultsComponent,
    PacingSettingsModalComponent,
    SavedPacingPlansComponent,
  ],
  providers: [PacingFormStore, PacingSavedPlanStore, LinkedRaceStore],
  templateUrl: './pacing-page.component.html',
  styleUrl: './pacing-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingPageComponent implements OnInit {
  readonly form = inject(PacingFormStore);
  private pacingService = inject(PacingService);
  private raceService = inject(RaceService);
  private linkedRace = inject(LinkedRaceStore);
  private route = inject(ActivatedRoute);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private savedStore = inject(PacingSavedPlanStore);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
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

  /** The inputs of the plan on screen while its settings are open: Cancel goes back to them. */
  private inputsBefore: PacingInputs | null = null;
  showSettingsModal = false;
  /** The plan being made: a second click while it runs must not ask for another. */
  private generation: Subscription | null = null;
  /** Label of the saved plan being shown, used as its title. */
  readonly openedLabel = signal<string | null>(null);

  private errorSubject = new BehaviorSubject<string | null>(null);
  readonly localError$ = this.errorSubject.asObservable();

  ngOnInit(): void {
    // Opened for a race: not the plan left on screen for another one.
    if (this.route.snapshot.queryParamMap.has('raceId')) this.pacingService.clearPlan();
    this.followWithFocus();

    // Seed the (user-editable) form model with the athlete's defaults.
    this.pacingService
      .getDefaults()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (defaults) => this.form.patchProfile(defaults),
        error: () => undefined, // defaults unavailable: the athlete fills the fields
      });

    // Fatigue resistance from the FRI and race-day wind, only into fields the athlete left empty.
    this.context$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((context) => {
      if (context) this.form.applyContext(context);
    });

    this.savedStore.loadList();

    // Seed discipline / swim distance from the linked race; the race itself renders via linkedRace$.
    this.linkedRace.context$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ race, goalId }) => {
        if (!race) return;
        this.linkedGoalId = goalId;
        this.form.applyRace(race);
      });
  }

  onCourseSelected(leg: CourseLeg, course: GpxCourse): void {
    this.form.setCourse(leg, course);
    this.clearError();
  }

  clearError(): void {
    this.errorSubject.next(null);
  }

  blockedReason(linkedRace: Race | null): string | null {
    return generateBlockedReason({ ...this.form.inputs(), linkedRace }, this.translate);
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
    this.inputsBefore = this.form.inputs();
    this.showSettingsModal = true;
  }

  settingsChanged(): boolean {
    return !!this.inputsBefore && !sameInputs(this.form.inputs(), this.inputsBefore);
  }

  /** Closed without a new plan: the plan on screen keeps the inputs it was made from. */
  cancelSettings(): void {
    if (this.inputsBefore) this.form.restore(this.inputsBefore);
    this.errorSubject.next(null);
    this.closeSettings();
  }

  private closeSettings(): void {
    this.inputsBefore = null;
    this.showSettingsModal = false;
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
          this.form.applySaved(saved);
          this.openedLabel.set(saved.label);
        },
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  removeSaved(plan: SavedPacingPlan): void {
    void this.savedStore.remove(plan);
  }

  /** The form and the plan take each other's place: the focus goes to the title of the new one. */
  private followWithFocus(): void {
    this.pacingPlan$
      .pipe(
        map((plan) => !!plan),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() =>
        afterNextRender(() => this.host.nativeElement.querySelector('h1')?.focus(), {
          injector: this.injector,
        }),
      );
  }

  private saveRequest(plan: PacingPlanResponse, linkedRace: Race | null): SavePacingPlanRequest {
    const title = planTitle(linkedRace?.title ?? null, this.form.courseNames());
    return {
      label: defaultPlanLabel(
        title,
        this.translate.instant('PACING.DISCIPLINE_' + this.form.discipline()),
        this.translate.instant('PACING.SAVED.DEFAULT_LABEL'),
      ),
      raceId: linkedRace?.id,
      goalId: this.linkedGoalId ?? undefined,
      discipline: this.form.discipline(),
      athleteProfile: this.form.profile(),
      bikeLoops: this.form.bikeLoops(),
      runLoops: this.form.runLoops(),
      plan,
    };
  }

  private runPlanGeneration(linkedRace: Race | null, opts: { saveRequest: boolean }): void {
    if (this.blockedReason(linkedRace) || this.generation?.closed === false) return;
    this.errorSubject.next(null);
    this.form.resolveTargets();

    const { discipline, profile, bikeCourse, runCourse, bikeLoops, runLoops } = this.form.inputs();
    const bike = this.form.needsBike();
    const run = this.form.needsRun();
    const source$: Observable<PacingPlanResponse> = linkedRace
      ? this.pacingService.generateFromRace(linkedRace.id, profile, discipline, bikeLoops, runLoops)
      : this.pacingService.generatePacingPlan(
          null,
          bike ? (bikeCourse?.file ?? null) : null,
          run ? (runCourse?.file ?? null) : null,
          profile,
          discipline,
          bike ? bikeLoops : 1,
          run ? runLoops : 1,
        );

    this.generation = source$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
      discipline: this.form.discipline(),
      athleteProfile: this.form.profile(),
      bikeLoops: this.form.bikeLoops(),
      runLoops: this.form.runLoops(),
      label: `${this.form.discipline()} - ${linkedRace.title}`,
    };
    this.raceService
      .saveSimulationRequest(req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }
}
