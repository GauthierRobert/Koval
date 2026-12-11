import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
  computed,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { interval } from 'rxjs';
import { filter, map, switchMap, take, tap } from 'rxjs/operators';
import {
  ActiveSessionState,
  WorkoutExecutionService,
} from '../../../services/workout-execution.service';
import { BluetoothService } from '../../../services/bluetooth.service';
import { TrainingService } from '../../../services/training.service';
import { AuthService } from '../../../services/auth.service';
import { PipService } from '../../../services/pip.service';
import { freeRideTraining, isFreeRide } from '../../../services/free-ride';
import { IconComponent } from '../../shared/icon/icon.component';
import { EndRideDialogComponent } from './end-ride-dialog/end-ride-dialog.component';
import { GrandmaGameComponent } from './grandma-game/grandma-game.component';
import { GameI18nService } from './grandma-game/game-i18n.service';
import type { RideOutcome } from './grandma-game/ride-progress';
import { loadPreferences, savePreferences } from './grandma-game/game-preferences';
import { MapId } from './grandma-game/maps/map-types';
import { prefetchGrandmaScene } from './grandma-game/scene/scene-prefetch';
import { buildPipData, PipData } from './live-pip';
import { RideControlBarComponent } from './ride-control-bar/ride-control-bar.component';
import { RideDataViewComponent } from './ride-data-view/ride-data-view.component';
import { RideSetupComponent, RideView } from './ride-setup/ride-setup.component';
import { SessionSummaryComponent } from './session-summary/session-summary.component';

const VIEW_KEY = 'koval.liveSession.view';

/**
 * The home-trainer ride: a start screen (free ride or workout, grandma or data, route,
 * sensors, one Start button), then the ride itself on the full-screen grandma game or the
 * data screen. Both views share one ride: the game stays mounted (hidden) behind the data
 * screen, so switching never sends the rider back to the start line.
 */
@Component({
  selector: 'app-live-dashboard',
  standalone: true,
  imports: [
    AsyncPipe,
    NgTemplateOutlet,
    TranslatePipe,
    IconComponent,
    EndRideDialogComponent,
    GrandmaGameComponent,
    RideControlBarComponent,
    RideDataViewComponent,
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
  private readonly pip = inject(PipService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly gameI18n = inject(GameI18nService);

  /** Once shown, the game stays mounted for the rest of the ride (see class comment). */
  gameMounted = false;
  readonly state$ = this.execution.state$.pipe(
    tap((s) => {
      const playable = s.isActive && this.canPlay(s);
      // Fetch the game's strings as soon as a ride could show it, before the view switches.
      if (playable) this.gameI18n.load();
      this.gameMounted = playable && (this.gameMounted || this.view === 'game');
    }),
  );
  readonly metrics$ = this.bluetooth.metrics$;
  readonly ergState$ = this.bluetooth.ergState$;
  readonly ftp$ = this.trainingService.ftp$;
  readonly user$ = this.auth.user$;
  readonly connectedSensors$ = this.bluetooth.devices$.pipe(
    map((devices) => Object.values(devices).filter((d) => d.status === 'connected').length),
  );

  view: RideView = localStorage.getItem(VIEW_KEY) === 'data' ? 'data' : 'game';
  mapId: MapId = loadPreferences().mapId;
  readonly showExitConfirm = signal(false);
  readonly isPipActive = signal(false);
  /** The grandma world is built: until then Start stays locked behind its loading screen. */
  readonly gameReady = signal(false);
  /** The ride with grandma so far (refreshed by the game), for the end summary. */
  readonly gameRecap = signal<RideOutcome | null>(null);
  /** Shown once there is something to tell: half a minute of riding at least. */
  readonly shownRecap = computed(() => {
    const recap = this.gameRecap();
    return recap && recap.rideSeconds >= 30 ? recap : null;
  });
  /** The ride whose Start was pressed (its clock shows 0:00 for up to a second). */
  private startedTraining: unknown = null;
  private resumeOnCancel = false;

  ngOnInit(): void {
    // Download and prepare the 3D ride in idle moments, so the start screen is quick.
    prefetchGrandmaScene(this.mapId);
    // Devices paired on an earlier visit come back without the chooser where the browser allows.
    void this.bluetooth.restoreKnownDevices();
    // ?demo=1 loads a workout with simulated sensors (promo capture, smoke tests).
    if (this.route.snapshot.queryParamMap.get('demo') === '1') this.activateDemoMode();

    const keep = takeUntilDestroyed<void>(this.destroyRef);
    this.pip.onPlay.pipe(keep).subscribe(() => this.execution.resumeWorkout());
    this.pip.onPause.pipe(keep).subscribe(() => this.execution.pauseWorkout());
    this.pip.onStop.pipe(keep).subscribe(() => this.endRide());
    interval(1000)
      .pipe(
        filter(() => this.isPipActive()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.pip.updateCanvas(this.pipData(this.execution.currentState)));
  }

  ngOnDestroy(): void {
    if (this.isPipActive()) void this.pip.exitPip();
    this.exitFullscreen();
  }

  canPlay(state: ActiveSessionState): boolean {
    return state.training?.sportType === 'CYCLING';
  }

  hasStarted(state: ActiveSessionState): boolean {
    return state.elapsedTotalSeconds > 0 || this.startedTraining === state.training;
  }

  isFree(state: ActiveSessionState): boolean {
    return isFreeRide(state.training);
  }

  setView(view: RideView): void {
    this.view = view;
    localStorage.setItem(VIEW_KEY, view);
    if (view === 'game') this.gameMounted = this.execution.currentState.isActive;
  }

  setMap(id: MapId): void {
    this.mapId = id;
    savePreferences({ ...loadPreferences(), mapId: id });
    prefetchGrandmaScene(id);
  }

  startFreeRide(): void {
    this.execution.startWorkout(
      freeRideTraining(this.translate.instant('LIVE_SESSION.FREE_RIDE_TITLE')),
    );
  }

  onGameReady(ready: boolean): void {
    this.gameReady.set(ready);
  }

  /** The one Start button: full screen for the game, slope mode for a free ride, go. */
  start(state: ActiveSessionState): void {
    // The button is locked meanwhile; this also covers a keyboard or stale click.
    if (this.canPlay(state) && this.view === 'game' && !this.gameReady()) return;
    this.startedTraining = state.training;
    if (this.canPlay(state) && this.view === 'game')
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    if (this.isFree(state) && this.bluetooth.currentErgState.simulationSupported)
      this.bluetooth.setResistanceMode('sim');
    this.execution.resumeWorkout();
  }

  cancelSetup(): void {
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

  async togglePip(): Promise<void> {
    await this.pip.togglePip(this.pipData(this.execution.currentState));
    this.isPipActive.set(this.pip.isPipActive);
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

  discardRide(): void {
    this.showExitConfirm.set(false);
    this.execution.discardWorkout();
    this.leaveRide();
  }

  retrySave(): void {
    this.execution.retrySave();
  }

  closeSummary(): void {
    this.gameRecap.set(null);
    this.execution.closeSummary();
  }

  private leaveRide(): void {
    this.exitFullscreen();
    if (this.isPipActive()) {
      void this.pip.exitPip();
      this.isPipActive.set(false);
    }
  }

  private exitFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  }

  private pipData(state: ActiveSessionState): PipData {
    const ftp = this.auth.currentUser?.ftp || this.trainingService.currentFtp;
    const finish = this.translate.instant('LIVE_SESSION.PIP_FINISH');
    return buildPipData(state, this.bluetooth.currentMetrics, ftp, finish);
  }

  private activateDemoMode(): void {
    void this.bluetooth.toggleSimulation(true);
    if (this.execution.currentState.training) return;
    this.trainingService.loadTrainings();
    this.trainingService.trainings$
      .pipe(
        filter((list) => list.length > 0),
        take(1),
        // The library holds summaries only: fetch the full workout (blocks) to ride it.
        switchMap((list) =>
          this.trainingService.getTrainingById(
            (list.find((t) => t.sportType === 'CYCLING') ?? list[0]).id,
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((training) => this.execution.startWorkout(training));
  }
}
