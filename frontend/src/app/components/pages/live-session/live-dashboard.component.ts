import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  ActiveSessionState,
  WorkoutExecutionService,
} from '../../../services/workout-execution.service';
import { BluetoothService } from '../../../services/bluetooth.service';
import { TrainingService } from '../../../services/training.service';
import { Training } from '../../../models/training.model';
import { GrandmaGameComponent } from './grandma-game/grandma-game.component';
import { SessionSummaryComponent } from './session-summary/session-summary.component';
import { RideControlsComponent } from './ride-controls/ride-controls.component';
import { PipService } from '../../../services/pip.service';
import { targetPercentAt } from '../../../services/workout-session.util';
import { AuthService } from '../../../services/auth.service';
import { formatPace, formatTimeMS } from '../../shared/format/format.utils';
import { filter, switchMap, take } from 'rxjs/operators';

@Component({
  selector: 'app-live-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    GrandmaGameComponent,
    SessionSummaryComponent,
    RideControlsComponent,
  ],
  templateUrl: './live-dashboard.component.html',
  styleUrl: './live-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveDashboardComponent implements AfterViewInit, OnDestroy {
  private translate = inject(TranslateService);
  private executionService = inject(WorkoutExecutionService);
  private bluetoothService = inject(BluetoothService);
  private trainingService = inject(TrainingService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);

  state$ = this.executionService.state$;
  metrics$ = this.bluetoothService.metrics$;
  ergState$ = this.bluetoothService.ergState$;
  ftp$ = this.trainingService.ftp$;
  /** Chosen view; until the rider picks one, cycling rides open on the grandma ride. */
  view: 'game' | 'data' | null = null;
  isPipActive = false;
  showExitConfirm = false;
  private pipService = inject(PipService);
  private destroyRef = inject(DestroyRef);

  async togglePip(state: ActiveSessionState) {
    await this.pipService.togglePip(this.pipData(state));
    this.isPipActive = this.pipService.isPipActive;
  }

  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;
  private ctx!: CanvasRenderingContext2D;
  private animationFrame?: number;
  private chartColors = {
    grid: 'rgba(255, 255, 255, 0.1)',
    label: 'rgba(255, 255, 255, 0.5)',
    axis: 'rgba(255, 255, 255, 0.3)',
    line: '#ff9d00',
    fill: 'rgba(52, 152, 219, 0.1)',
  };

  ngAfterViewInit() {
    this.ctx = this.canvas.nativeElement.getContext('2d')!;
    this.resolveChartColors();
    this.resizeCanvas();
    this.drawGraph();

    // Demo mode: ?demo=1 auto-loads a workout and toggles bluetooth simulation.
    // Used by the promo capture spec; also exposes an entry point for first-time users
    // who don't own a physical trainer.
    if (this.route.snapshot.queryParamMap.get('demo') === '1') {
      this.activateDemoMode();
    }

    // Wire PiP controls
    this.pipService.onPlay.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const state = this.executionService.currentState;
      if (state.isPaused) this.togglePause(state);
    });
    this.pipService.onPause.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const state = this.executionService.currentState;
      if (!state.isPaused) this.togglePause(state);
    });
    this.pipService.onStop.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.stopWorkout();
    });
  }

  resizeCanvas() {
    const parent = this.canvas.nativeElement.parentElement!;
    this.canvas.nativeElement.width = parent.clientWidth;
    this.canvas.nativeElement.height = parent.clientHeight;
  }

  // Canvas APIs can't use var(), so we pull computed values once and cache them.
  private resolveChartColors(): void {
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue('--accent-color').trim();
    if (accent) this.chartColors.line = accent;
  }

  drawGraph() {
    const state = this.executionService.currentState;
    const canvas = this.canvas.nativeElement;
    const ctx = this.ctx;
    const padding = { left: 40, right: 10, top: 10, bottom: 20 };
    const chartWidth = canvas.width - padding.left - padding.right;
    const chartHeight = canvas.height - padding.top - padding.bottom;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Y-Axis Labels & Grid
    ctx.strokeStyle = this.chartColors.grid;
    ctx.fillStyle = this.chartColors.label;
    ctx.font = '10px Inter';
    ctx.textAlign = 'right';
    ctx.lineWidth = 1;

    const maxPower = 400;
    const ySteps = 4;
    for (let i = 0; i <= ySteps; i++) {
      const val = (maxPower / ySteps) * i;
      const y = padding.top + chartHeight - (val / maxPower) * chartHeight;

      // Grid Line
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(padding.left + chartWidth, y);
      ctx.stroke();

      // Label
      const label = state.training?.sportType === 'CYCLING' ? `${val}W` : val.toString() + '%';
      ctx.fillText(label, padding.left - 8, y + 4);
    }

    // Draw Base Line (X-Axis)
    ctx.strokeStyle = this.chartColors.axis;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top + chartHeight);
    ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
    ctx.stroke();

    if (state.history.length > 0) {
      ctx.beginPath();
      ctx.strokeStyle = this.chartColors.line;
      ctx.lineWidth = 2;

      const step = chartWidth / Math.max(state.history.length, 300);

      state.history.forEach((m, i) => {
        const x = padding.left + i * step;
        const normalizedPower = Math.min(m.power, maxPower);
        const y = padding.top + chartHeight - (normalizedPower / maxPower) * chartHeight;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Fill secondary area
      ctx.lineTo(padding.left + (state.history.length - 1) * step, padding.top + chartHeight);
      ctx.lineTo(padding.left, padding.top + chartHeight);
      ctx.fillStyle = this.chartColors.fill;
      ctx.fill();
    }

    this.animationFrame = requestAnimationFrame(() => this.drawGraph());

    // Also update PiP if active
    if (this.isPipActive) {
      this.pipService.updateCanvas(this.pipData(this.executionService.currentState));
    }
  }

  private pipData(state: ActiveSessionState) {
    const metrics = this.bluetoothService.currentMetrics;
    const block = state.flatBlocks[state.currentBlockIndex];
    const next = state.flatBlocks[state.currentBlockIndex + 1];
    const ftp = this.authService.currentUser?.ftp || this.trainingService.currentFtp;
    return {
      power: metrics.power,
      target: this.getTargetPower(state),
      hr: metrics.heartRate || 0,
      time: this.formatTime(this.blockClock(state)),
      color: this.getPowerColor(state),
      blockLabel: block?.label || 'WORKOUT',
      nextStepLabel: next?.label || 'FINISH',
      nextStepPower:
        next && ftp
          ? Math.round((ftp * (next.intensityTarget || 0) * state.intensityPercent) / 10000)
          : 0,
      totalTime: this.formatTime(state.elapsedTotalSeconds),
      isPaused: state.isPaused,
    };
  }

  /** Countdown for timed blocks; time spent for open-ended ones. */
  blockClock(state: ActiveSessionState): number {
    const duration = state.flatBlocks[state.currentBlockIndex]?.durationSeconds ?? 0;
    return duration > 0 ? state.remainingBlockSeconds : state.blockElapsedSeconds;
  }

  openDevices(): void {
    this.bluetoothService.toggleDeviceManager(true);
  }

  ngOnDestroy() {
    if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
    if (this.isPipActive) void this.pipService.exitPip();
  }

  private activateDemoMode(): void {
    void this.bluetoothService.toggleSimulation(true);
    if (this.executionService.currentState.training) return;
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
      .subscribe((training) => this.executionService.startWorkout(training));
  }

  formatTime(seconds: number | undefined): string {
    return formatTimeMS(seconds);
  }

  getBlockProgress(state: ActiveSessionState): number {
    const duration = state.flatBlocks[state.currentBlockIndex]?.durationSeconds || 0;
    if (duration === 0) return 0;
    return (state.blockElapsedSeconds / duration) * 100;
  }

  getTargetPower(state: ActiveSessionState): number {
    if (!state.training) return 0;
    if (state.training.sportType !== 'CYCLING') return this.getCurrentTargetIntensity(state);
    return state.targetWatts ?? 0;
  }

  getCurrentTargetIntensity(state: ActiveSessionState): number {
    const block = state.flatBlocks[state.currentBlockIndex];
    if (!block) return 0;
    const planned = targetPercentAt(block, state.blockElapsedSeconds) ?? 0;
    return Math.round((planned * state.intensityPercent) / 100);
  }

  calculateIntensityValue(
    percent: number | undefined,
    training: Training | null | undefined,
  ): string {
    if (percent === undefined || !training) return '0';
    const user = this.authService.currentUser;

    if (training.sportType === 'CYCLING') {
      if (!user?.ftp) return `${percent}%`;
      return Math.round((percent * user.ftp) / 100).toString();
    }

    if (training.sportType === 'RUNNING') {
      if (!user?.functionalThresholdPace) return `${percent}%`;
      const secondsPerKm = user.functionalThresholdPace / (percent / 100);
      return this.formatPaceValue(secondsPerKm);
    }

    if (training.sportType === 'SWIMMING') {
      if (!user?.criticalSwimSpeed) return `${percent}%`;
      const secondsPer100m = user.criticalSwimSpeed / (percent / 100);
      return this.formatPaceValue(secondsPer100m);
    }

    return percent.toString();
  }

  getSportUnit(training: Training | null | undefined): string {
    if (!training) return '';
    if (training.sportType === 'CYCLING') return 'W';
    if (training.sportType === 'RUNNING') return '/km';
    if (training.sportType === 'SWIMMING') return '/100m';
    return '%';
  }

  getSportLabel(training: Training | null | undefined): string {
    if (!training) return this.translate.instant('LIVE_SESSION.SPORT_LABEL_POWER');
    if (training.sportType === 'CYCLING')
      return this.translate.instant('LIVE_SESSION.SPORT_LABEL_WATTS');
    if (training.sportType === 'RUNNING' || training.sportType === 'SWIMMING')
      return this.translate.instant('LIVE_SESSION.SPORT_LABEL_PACE');
    return this.translate.instant('LIVE_SESSION.SPORT_LABEL_INTENSITY');
  }

  formatPaceValue(totalSeconds: number): string {
    return formatPace(totalSeconds);
  }

  getPowerColor(state: ActiveSessionState): string {
    if (state.targetWatts === null) return '#e5e7eb'; // No target: neutral
    const diff = Math.abs(state.targetWatts - this.bluetoothService.currentMetrics.power);
    const tolerance = Math.max(10, state.targetWatts * 0.05);
    if (diff <= tolerance) return '#34d399'; // On target
    if (diff <= tolerance * 3) return '#fbbf24'; // Drifting
    return '#f87171'; // Off
  }

  async togglePause(state: ActiveSessionState) {
    this.executionService.togglePause();
    // Sync PiP state immediately if active
    if (this.isPipActive) {
      await this.pipService.updatePlaybackState(!state.isPaused);
    }
  }

  skipBlock() {
    this.executionService.skipBlock();
  }

  isGameView(state: ActiveSessionState): boolean {
    return this.view ? this.view === 'game' : state.training?.sportType === 'CYCLING';
  }

  setView(view: 'game' | 'data') {
    this.view = view;
  }

  private resumeOnCancel = false;

  stopWorkout() {
    this.resumeOnCancel = !this.executionService.currentState.isPaused;
    this.executionService.pauseWorkout();
    this.showExitConfirm = true;
  }

  cancelExit() {
    this.showExitConfirm = false;
    // Only resume a ride that was running when Stop was pressed.
    if (this.resumeOnCancel) this.executionService.resumeWorkout();
  }

  /** Ends the ride; the execution service saves it (with retry on failure). */
  saveAndSync() {
    this.showExitConfirm = false;
    this.executionService.stopWorkout();
    this.closePip();
  }

  discardSession() {
    this.showExitConfirm = false;
    this.executionService.discardWorkout();
    this.closePip();
  }

  retrySave() {
    this.executionService.retrySave();
  }

  closeSummary() {
    this.executionService.closeSummary();
  }

  private closePip() {
    if (this.isPipActive) {
      void this.pipService.exitPip();
      this.isPipActive = false;
    }
  }
}
