import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  effect,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { map, tap } from 'rxjs/operators';
import {
  ActiveSessionState,
  WorkoutExecutionService,
} from '../../../services/workout-execution.service';
import { BluetoothService, LiveMetrics } from '../../../services/bluetooth.service';
import { TrainingService } from '../../../services/training.service';
import { AuthService } from '../../../services/auth.service';
import { freeRideTraining, isFreeRide } from '../../../services/free-ride';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { formatTimeHMS } from '../../shared/format/format.utils';
import { CoversShellDirective } from '../../shared/covers-shell/covers-shell.directive';
import { EndRideDialogComponent } from './end-ride-dialog/end-ride-dialog.component';
import { FocusWhenDirective } from './focus-when.directive';
import { GrandmaGameComponent } from './grandma-game/grandma-game.component';
import { rideStage, RideStage } from './grandma-game/engine/workout-stage';
import { GameI18nService } from './grandma-game/game-i18n.service';
import type { RideOutcome } from './grandma-game/ride-progress';
import type { RideHighlights } from './grandma-game/ride-highlights';
import { loadPreferences, savePreferences } from './grandma-game/game-preferences';
import { WORLD_INDEX } from './grandma-game/maps/world/world-map';
import { regionOf, RouteStart } from './grandma-game/maps/world/world-starts';
import { ride3dFiles } from './grandma-game/ride3d/ride3d-files';
import { canRide3d } from './grandma-game/ride3d/ride3d-support';
import { RidePip, startDemoRide } from './ride-pip';
import { RideControlBarComponent } from './ride-control-bar/ride-control-bar.component';
import { RideGameActionsComponent } from './ride-game-actions/ride-game-actions.component';
import { RideChoice, RideHomeComponent } from './ride-home/ride-home.component';
import {
  RideLoading,
  RideLoadingComponent,
  TIP_COUNT,
} from './ride-loading/ride-loading.component';
import { RideNoticesComponent } from './ride-notices/ride-notices.component';
import { RideSetupComponent } from './ride-setup/ride-setup.component';
import { SessionSummaryComponent } from './session-summary/session-summary.component';

/** From this much riding, deleting it asks once more. */
const ASK_BEFORE_DISCARD_SECONDS = 60;

/**
 * Where a ride stands on this page: nothing picked, getting ready to set off, the world being
 * loaded, on the road, over.
 */
type RidePhase = 'home' | 'setup' | 'loading' | 'riding' | 'summary';

/**
 * The home-trainer ride, one screen after the other: what to ride, where to start in grandma's
 * world, the loading screen (everything the ride needs is fetched and built there, never on the
 * road), then the ride itself on the full-screen game, its HUD carrying the numbers (and a
 * picture-in-picture window for them on request), and the summary.
 */
@Component({
  selector: 'app-live-dashboard',
  standalone: true,
  imports: [
    AsyncPipe,
    CoversShellDirective,
    EndRideDialogComponent,
    FocusWhenDirective,
    GrandmaGameComponent,
    RideControlBarComponent,
    RideGameActionsComponent,
    RideHomeComponent,
    RideLoadingComponent,
    RideNoticesComponent,
    RideSetupComponent,
    SessionSummaryComponent,
  ],
  templateUrl: './live-dashboard.component.html',
  styleUrl: './live-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveDashboardComponent implements OnInit, OnDestroy {
  private readonly translate = inject(TranslateService);
  private readonly execution = inject(WorkoutExecutionService);
  private readonly bluetooth = inject(BluetoothService);
  private readonly trainingService = inject(TrainingService);
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly gameI18n = inject(GameI18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** From Start on, the game stays mounted for the rest of the ride. */
  gameMounted = false;
  readonly state$ = this.execution.state$.pipe(tap((s) => this.syncGame(s)));
  /** The game's strings are loaded: it and its route picker wait for them (see the service). */
  readonly gameStrings = this.gameI18n.ready;
  readonly metrics$ = this.bluetooth.metrics$;
  readonly ergState$ = this.bluetooth.ergState$;
  readonly ftp$ = this.trainingService.ftp$;
  readonly user$ = this.auth.user$;
  readonly connectedSensors$ = this.bluetooth.devices$.pipe(
    map((devices) => Object.values(devices).filter((d) => d.status === 'connected').length),
  );

  readonly startPlace = signal<RouteStart>(loadPreferences().start);
  readonly region = computed(() => regionOf(this.startPlace()));
  readonly placeName = computed(() => WORLD_INDEX.node(this.startPlace().node)?.name ?? '');
  readonly showExitConfirm = signal(false);
  /** A ride was set aside or finished on this page: the focus goes to the choices again. */
  readonly backToChoices = signal(false);
  readonly ridePip = new RidePip(() => this.endRide());
  /** The world is built and drawn: until then the loading screen stands before it. */
  readonly gameReady = signal(false);
  readonly loading = signal<RideLoading>({ done: 0, step: 'files' });
  /** What grandma says on the loading screen: another tip each ride. */
  readonly tip = signal(1);
  /** The ride with grandma so far (refreshed by the game), for the end summary. */
  readonly gameRecap = signal<RideOutcome | null>(null);
  /** The ride's line, moments and pictures (refreshed by the game), for the end summary. */
  readonly gameHighlights = signal<RideHighlights | null>(null);
  /** Shown once there is something to tell: half a minute of riding at least. */
  readonly shownRecap = computed(() => {
    const recap = this.gameRecap();
    return recap && recap.rideSeconds >= 30 ? recap : null;
  });
  /** The ride whose Start was pressed: its world is loading, or it is on the road. */
  private launched: unknown = null;
  /** The ride that set off (its clock shows 0:00 for up to a second). */
  private startedTraining: unknown = null;
  private resumeOnCancel = false;
  private fetching = false;
  private resumeWhenReady = false;

  constructor() {
    // The strings arrived between two ticks of the ride: the game can be mounted now.
    effect(() => {
      if (!this.gameStrings()) return;
      this.syncGame(this.execution.currentState);
      this.cdr.markForCheck();
    });
  }

  ngOnInit(): void {
    this.execution.showUnsaved();
    // Devices paired on an earlier visit come back without the chooser where the browser allows.
    void this.bluetooth.restoreKnownDevices();
    // ?demo=1 loads a workout with simulated sensors (promo capture, smoke tests).
    if (this.route.snapshot.queryParamMap.get('demo') === '1') {
      void this.bluetooth.toggleSimulation(true);
      runInInjectionContext(this.injector, () => startDemoRide(this.destroyRef));
    }
  }

  ngOnDestroy(): void {
    this.ridePip.close();
    this.exitFullscreen();
  }

  hasStarted(state: ActiveSessionState): boolean {
    return state.elapsedTotalSeconds > 0 || this.startedTraining === state.training;
  }

  isFree(state: ActiveSessionState): boolean {
    return isFreeRide(state.training);
  }

  /** Length of the whole workout, 0 for a free ride (it has no end). */
  plannedSeconds(state: ActiveSessionState): number {
    if (isFreeRide(state.training)) return 0;
    return state.flatBlocks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0);
  }

  /** The workout block being ridden as a stretch of the game's road; null on a free ride. */
  stage(state: ActiveSessionState): RideStage | null {
    if (isFreeRide(state.training)) return null;
    return rideStage(state.flatBlocks, state.currentBlockIndex, state.remainingBlockSeconds);
  }

  phaseOf(state: ActiveSessionState): RidePhase {
    if (state.finalSummary) return 'summary';
    if (!state.training) return 'home';
    if (!this.hasStarted(state) && this.launched !== state.training) return 'setup';
    return this.gameReady() && this.hasStarted(state) ? 'riding' : 'loading';
  }

  /**
   * What the ride needs starts coming as soon as one is picked; the game is mounted, behind the
   * loading screen, once Start is pressed (or at once for a ride that comes back).
   */
  private syncGame(s: ActiveSessionState): void {
    if (s.isActive) this.fetchAhead();
    const launched = this.launched === s.training || this.hasStarted(s);
    this.gameMounted = s.isActive && launched && this.gameStrings();
  }

  /** The game's words, and the 3D ride where it can be drawn: fetched while the rider chooses. */
  private fetchAhead(): void {
    this.gameI18n.load();
    if (this.fetching) return;
    this.fetching = true;
    if (canRide3d()) void ride3dFiles().load();
  }

  setStart(start: RouteStart): void {
    this.startPlace.set(start);
    savePreferences({ ...loadPreferences(), start });
  }

  startFreeRide(): void {
    this.execution.startWorkout(
      freeRideTraining(this.translate.instant('LIVE_SESSION.FREE_RIDE_TITLE')),
    );
  }

  /** Loads a planned ride (riding it completes the planned workout) or one of the library. */
  loadRide({ training, scheduledWorkoutId }: RideChoice): void {
    this.execution.startWorkout(training, scheduledWorkoutId);
  }

  /** Start: full screen (the browser wants a click for it), and the world begins to load. */
  launch(): void {
    const state = this.execution.currentState;
    if (!state.training || !this.gameStrings()) return;
    this.launched = state.training;
    this.loading.set({ done: 0, step: 'files' });
    this.tip.set(1 + (loadPreferences().rides % TIP_COUNT));
    this.syncGame(state);
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

  /**
   * The world is being built again under a ride (another quality was chosen): the ride waits for
   * it, so that no block goes by unseen.
   */
  onLoading(loading: RideLoading, state: ActiveSessionState): void {
    if (this.gameReady() && this.hasStarted(state) && !state.isPaused) {
      this.resumeWhenReady = true;
      this.execution.pauseWorkout();
    }
    this.loading.set(loading);
  }

  onReady(ready: boolean): void {
    this.gameReady.set(ready);
    if (!ready || !this.resumeWhenReady) return;
    this.resumeWhenReady = false;
    this.execution.resumeWorkout();
  }

  /** Turning the pedals for good: not a sensor's murmur, not a foot being clipped in. */
  pedalling(metrics: LiveMetrics | null): boolean {
    return !!metrics && (metrics.power >= 30 || metrics.cadence >= 30);
  }

  backToSetup(): void {
    this.launched = null;
    this.gameReady.set(false);
    this.syncGame(this.execution.currentState);
    this.exitFullscreen();
  }

  /** All is ready and the rider sets off: slope mode for a free ride, and the clock runs. */
  start(state: ActiveSessionState): void {
    if (!this.gameReady() || this.hasStarted(state)) return;
    this.startedTraining = state.training;
    if (this.isFree(state) && this.bluetooth.currentErgState.simulationSupported)
      this.bluetooth.setResistanceMode('sim');
    this.execution.resumeWorkout();
  }

  cancelSetup(): void {
    this.launched = this.startedTraining = null;
    this.backToChoices.set(true);
    this.execution.discardWorkout();
  }

  /** Free ride in slope mode: the trainer follows grandma's road. */
  onGrade(percent: number): void {
    const erg = this.bluetooth.currentErgState;
    if (this.isFree(this.execution.currentState) && erg.mode === 'sim')
      this.bluetooth.setGrade(percent);
  }

  openDevices(): void {
    this.bluetooth.toggleDeviceManager(true);
  }

  endRide(): void {
    this.resumeOnCancel = !this.execution.currentState.isPaused;
    this.execution.pauseWorkout();
    this.showExitConfirm.set(true);
  }

  keepRiding(): void {
    this.showExitConfirm.set(false);
    // Only resume a ride that was running when End was pressed.
    if (this.resumeOnCancel) this.execution.resumeWorkout();
  }

  /** Ends the ride; the execution service saves it (with retry on failure). */
  saveRide(): void {
    this.showExitConfirm.set(false);
    this.execution.stopWorkout();
    this.leaveRide();
  }

  /** Throws the ride away; more than a minute of riding is not lost on one tap. */
  async discardRide(state: ActiveSessionState): Promise<void> {
    const seconds = state.elapsedTotalSeconds;
    if (seconds >= ASK_BEFORE_DISCARD_SECONDS && !(await this.confirmDiscard(seconds))) return;
    this.showExitConfirm.set(false);
    this.execution.discardWorkout();
    this.leaveRide();
  }

  /** The unsaved ride stays on this device: this page shows it again until it is saved. */
  saveLater(): void {
    this.execution.saveLater();
    void this.router.navigate(['/dashboard']);
  }

  /** An unsaved ride is deleted, or one saved without its details stays that way. */
  async giveUpSaving(state: ActiveSessionState): Promise<void> {
    const lost = state.saveStatus === 'error';
    if (lost && !(await this.confirmDiscard(state.finalSummary?.totalDuration ?? 0))) return;
    this.closeSummary();
  }

  private confirmDiscard(seconds: number): Promise<boolean> {
    return this.confirmDialog.ask({
      title: this.translate.instant('LIVE_SESSION.DISCARD_CONFIRM_TITLE'),
      message: this.translate.instant('LIVE_SESSION.DISCARD_CONFIRM_TEXT', {
        time: formatTimeHMS(seconds),
      }),
      confirmLabel: this.translate.instant('LIVE_SESSION.DISCARD_CONFIRM_BTN'),
      danger: true,
    });
  }

  retrySave(): void {
    this.execution.retrySave();
  }

  closeSummary(): void {
    this.gameRecap.set(null);
    this.gameHighlights.set(null);
    this.backToChoices.set(true);
    this.execution.closeSummary();
  }

  private leaveRide(): void {
    this.launched = this.startedTraining = null;
    this.resumeWhenReady = false;
    this.exitFullscreen();
    this.ridePip.close();
  }

  private exitFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  }
}
