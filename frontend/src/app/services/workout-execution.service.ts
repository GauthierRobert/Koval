import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject,
  distinctUntilChanged,
  filter,
  interval,
  map,
  Subscription,
  take,
} from 'rxjs';
import { flattenElements, Training, WorkoutBlock } from '../models/training.model';
import { AuthService } from './auth.service';
import { BluetoothService } from './bluetooth.service';
import { DurationEstimationService } from './duration-estimation.service';
import { HistoryService } from './history.service';
import { TrainingService } from './training.service';
import { ScreenWakeLock } from './screen-wake-lock.util';
import { StravaUploadService } from './strava-upload.service';
import {
  clearCheckpoint,
  loadCheckpoint,
  RideCompanion,
  saveCheckpoint,
} from './workout-recovery.util';
import { WorkoutRecording } from './workout-recording';
import {
  ActiveSessionState,
  SaveStatus,
  SessionSummary,
  targetWattsAt,
  ZERO_AVERAGES,
} from './workout-session.util';

export type { LiveMetrics } from './sensor-fusion.util';
export type {
  ActiveSessionState,
  BlockSummary,
  SaveStatus,
  SessionSummary,
} from './workout-session.util';

/** Timer resolution; the recorded timeline itself follows the wall clock. */
const CLOCK_MS = 500;
/** A longer gap means the machine slept: auto-pause instead of inventing samples. */
const MAX_CATCH_UP_MS = 3 * 60_000;
/** Between two checkpoints a crash loses at most this much; a reload loses nothing. */
const CHECKPOINT_EVERY_SECONDS = 10;
/** How often a ride put aside ("Save later") tries to be saved again. */
const RETRY_ASIDE_MS = 60_000;

/**
 * Runs a structured workout against live sensor data: block timing, 1 Hz recording, ERG
 * targets, crash recovery and saving.
 *
 * Time comes from `Date.now()`, not from counting timer ticks: background tabs throttle
 * timers (down to once a minute), so each pump records every whole second that has elapsed.
 * Sensor notifications are not throttled and pump the clock too.
 */
@Injectable({ providedIn: 'root' })
export class WorkoutExecutionService {
  private readonly bluetooth = inject(BluetoothService);
  private readonly auth = inject(AuthService);
  private readonly trainingService = inject(TrainingService);
  private readonly historyService = inject(HistoryService);
  private readonly durations = inject(DurationEstimationService);
  private readonly stravaUpload = inject(StravaUploadService);
  private readonly wakeLock = new ScreenWakeLock();

  private rec: WorkoutRecording | null = null;
  private active = false;
  private paused = true;
  private lastTickAt: number | null = null;
  private finalSummary: SessionSummary | null = null;
  private saveStatus: SaveStatus = 'idle';
  /** Retries the save of a ride put aside ("Save later"); null while its summary is on screen. */
  private aside: Subscription | null = null;
  private recovered = false;
  private clock: Subscription | null = null;
  private metricsSub: Subscription | null = null;

  /** What the ride screen keeps with the ride's checkpoint: the game, where it was. */
  readonly companion = new RideCompanion(() => this.active);

  private readonly stateSubject = new BehaviorSubject<ActiveSessionState>(this.buildState());
  readonly state$ = this.stateSubject.asObservable();

  constructor() {
    this.auth.user$
      .pipe(
        filter(Boolean),
        map((user) => user.id),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((userId) => this.restore(userId));
    // A reload, a closed tab, a phone that puts the page away: the ride is kept to the second.
    addEventListener('pagehide', this.keepRide);
    document.addEventListener('visibilitychange', this.keepRide);
    // A garage with patchy Wi-Fi: the ride is saved as soon as the network is back.
    addEventListener('online', this.saveWhenOnline);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('pagehide', this.keepRide);
      document.removeEventListener('visibilitychange', this.keepRide);
      removeEventListener('online', this.saveWhenOnline);
      this.stopClock();
      this.bringBack();
      this.metricsSub?.unsubscribe();
      this.wakeLock.dispose();
    });
  }

  get currentState(): ActiveSessionState {
    return this.stateSubject.value;
  }

  /** A finished ride not (fully) stored yet: its summary stays until it is saved or given up. */
  private get unsaved(): boolean {
    return !!this.finalSummary && this.saveStatus !== 'saved';
  }

  /** Loads a workout, paused at 0:00. Refused while another ride is recorded or not saved yet. */
  startWorkout(training: Training, scheduledWorkoutId: string | null = null): boolean {
    if (this.active && (this.rec?.samples.length ?? 0) > 0) return false;
    if (this.unsaved) {
      this.showUnsaved(); // says why no other ride can start
      return false;
    }
    const flatBlocks = flattenElements(training.blocks ?? []).map((b) =>
      this.withDuration(b, training),
    );
    if (flatBlocks.length === 0) return false;

    this.reset();
    this.rec = new WorkoutRecording(training, flatBlocks, scheduledWorkoutId, (block, s) =>
      this.targetAt(training, block, s),
    );
    this.active = true;
    this.listenToSensors();
    this.emit();
    // Nothing to ride with yet: bring back last time's trainer, else offer pairing (or the
    // simulator) straight away. Opening the device manager also reconnects remembered devices
    // silently where the browser allows it.
    if (!this.bluetooth.hasLiveSource && !this.bluetooth.reconnectLastTrainer())
      this.bluetooth.toggleDeviceManager(true);
    return true;
  }

  togglePause(): void {
    if (this.paused) this.resumeWorkout();
    else this.pauseWorkout();
  }

  resumeWorkout(): void {
    if (!this.active || !this.paused) return;
    this.paused = false;
    this.lastTickAt = Date.now();
    this.clock = interval(CLOCK_MS).subscribe(() => this.pump());
    this.wakeLock.enable();
    this.applyTarget();
    this.emit();
  }

  pauseWorkout(): void {
    if (!this.active || this.paused) return;
    this.pump();
    if (!this.active) return; // the last block ended while catching up
    this.paused = true;
    this.lastTickAt = null;
    this.stopClock();
    // Hold no resistance while stopped: restarting against an ERG load is a wall.
    this.bluetooth.setTargetPower(null);
    this.wakeLock.disable();
    this.checkpoint();
    this.emit();
  }

  skipBlock(): void {
    this.changeRide((rec) => {
      if (rec.skip()) return true;
      this.finish();
      return false;
    });
  }

  /** Goes back to the start of the previous block (restarts the first one). */
  previousBlock(): void {
    this.changeRide((rec) => {
      rec.previous();
      return true;
    });
  }

  /** Adds time to the current timed block (default one minute). */
  extendBlock(seconds = 60): void {
    this.changeRide((rec) => rec.extendCurrentBlock(seconds));
  }

  /**
   * Shifts every target of the rest of the ride by `deltaPercent` points of the planned value
   * (e.g. +5 → 105 %, clamped to 50–150 %). ERG follows at once; recorded targets use the
   * adjusted values.
   */
  adjustIntensity(deltaPercent: number): void {
    this.changeRide((rec) => {
      rec.setIntensity(rec.intensityPercent + deltaPercent);
      return true;
    });
  }

  /** Back to the planned targets. */
  resetIntensity(): void {
    this.changeRide((rec) => {
      rec.setIntensity(100);
      return true;
    });
  }

  /**
   * Records the seconds already elapsed (so they keep the old target), applies `change`, then
   * pushes the new target to the trainer. `change` returns false when nothing changed.
   */
  private changeRide(change: (rec: WorkoutRecording) => boolean): void {
    if (!this.active || !this.rec) return;
    this.pump();
    if (!this.active || !this.rec) return; // the last block ended while catching up
    if (!change(this.rec)) return;
    this.applyTarget();
    this.checkpoint();
    this.emit();
  }

  /** Ends the ride and saves it. */
  stopWorkout(): void {
    if (!this.active) return;
    this.pump();
    if (this.active) this.finish();
  }

  /** Ends the ride without saving anything. */
  discardWorkout(): void {
    this.reset();
    this.metricsSub?.unsubscribe();
    this.metricsSub = null;
    clearCheckpoint();
    this.emit();
  }

  /** Retries a save that failed or lost its details (e.g. offline at the end of the ride). */
  retrySave(): void {
    if (!this.auth.currentUser) return; // signed out: it waits for its rider
    if (this.saveStatus === 'error' || this.saveStatus === 'partial') this.save();
  }

  /** Takes an unsaved ride off the screen: saving is retried until it works or the app closes. */
  saveLater(): void {
    if (!this.unsaved || this.aside) return;
    this.aside = interval(RETRY_ASIDE_MS).subscribe(() => this.retrySave());
    this.emit();
  }

  /** Brings back the summary of a ride put aside and still not saved. */
  showUnsaved(): void {
    if (!this.aside) return;
    this.bringBack();
    this.emit();
  }

  private bringBack(): void {
    this.aside?.unsubscribe();
    this.aside = null;
  }

  /** Leaves the summary for good: an unsaved ride is given up (the screen asks first). */
  closeSummary(): void {
    if (this.saveStatus === 'saving') return;
    clearCheckpoint();
    this.bringBack();
    this.finalSummary = null;
    this.rec = null;
    this.saveStatus = 'idle';
    this.emit();
  }

  private pump(): void {
    const rec = this.rec;
    if (!rec || !this.active || this.paused || this.lastTickAt === null) return;
    const now = Date.now();
    if (now - this.lastTickAt > MAX_CATCH_UP_MS) {
      this.lastTickAt = now;
      this.pauseWorkout();
      return;
    }
    let advanced = false;
    while (now - this.lastTickAt >= 1000) {
      this.lastTickAt += 1000;
      advanced = true;
      const sample = { ...this.bluetooth.currentMetrics, timestamp: new Date(this.lastTickAt) };
      if (!rec.record(sample)) {
        this.finish();
        return;
      }
      if (rec.samples.length % CHECKPOINT_EVERY_SECONDS === 0) this.checkpoint();
    }
    if (advanced) {
      this.applyTarget();
      this.emit();
    }
  }

  private finish(): void {
    this.stopClock();
    this.active = false;
    this.paused = true;
    this.lastTickAt = null;
    this.bluetooth.setTargetPower(null);
    this.wakeLock.disable();
    this.finalSummary = this.rec?.finish() ?? null;
    if (this.finalSummary) {
      // Kept until the save succeeds: a reload before then brings the ride back.
      this.checkpoint();
      this.emit();
      this.save();
    } else {
      clearCheckpoint(); // nothing recorded, nothing to keep
      this.rec = null;
      this.emit();
    }
  }

  private save(): void {
    const summary = this.finalSummary;
    if (!summary || this.saveStatus === 'saving' || this.saveStatus === 'saved') return;
    this.saveStatus = 'saving';
    this.emit();
    this.historyService
      .saveSession(summary, undefined, summary.completedAt, !this.aside)
      .pipe(take(1))
      .subscribe({
        next: (saved) => {
          if (this.finalSummary !== summary) return; // a new ride started meanwhile
          if (saved.detailsMissing) {
            // The second-by-second data only exists here: keep the ride until it is stored too.
            this.saveStatus = 'partial';
            this.tellRecovered();
            this.emit();
            return;
          }
          this.markSaved();
          // Emitted once the FIT file is stored: the ride can go to Strava.
          this.stravaUpload.shareRide(saved.id);
        },
        error: (err) => {
          if (this.finalSummary !== summary) return;
          // Already stored in full: only the answer to an earlier try was lost.
          if (err?.error?.code === 'SESSION_DUPLICATE') {
            this.markSaved();
            this.historyService.reload();
            return;
          }
          // The summary says so and offers a retry; the ride stays checkpointed.
          this.saveStatus = 'error';
          this.tellRecovered();
          this.emit();
        },
      });
  }

  /** A ride from an earlier visit still cannot be saved: say so once, wherever the rider is. */
  private tellRecovered(): void {
    if (this.recovered) this.bringBack();
    this.recovered = false;
  }

  private markSaved(): void {
    this.saveStatus = 'saved';
    if (this.aside) return this.closeSummary(); // nobody is looking at it
    clearCheckpoint();
    this.emit();
  }

  private applyTarget(): void {
    const live = this.active && !this.paused;
    this.bluetooth.setTargetPower(live ? (this.rec?.currentTarget() ?? null) : null);
  }

  private targetAt(training: Training, block: WorkoutBlock | undefined, s: number) {
    const ftp = this.auth.currentUser?.ftp || this.trainingService.currentFtp || null;
    return targetWattsAt(training, block, s, ftp);
  }

  /** Distance-only blocks get an estimated duration; blocks with neither stay open-ended. */
  private withDuration(block: WorkoutBlock, training: Training): WorkoutBlock {
    if ((block.durationSeconds ?? 0) > 0) return block;
    const estimate = this.durations.estimateDuration(block, training, null);
    return estimate > 0 ? { ...block, durationSeconds: estimate } : block;
  }

  private listenToSensors(): void {
    this.metricsSub?.unsubscribe();
    this.metricsSub = this.bluetooth.metrics$.subscribe(() => this.pump());
  }

  private stopClock(): void {
    this.clock?.unsubscribe();
    this.clock = null;
  }

  private reset(): void {
    this.stopClock();
    this.bringBack();
    this.bluetooth.setTargetPower(null);
    this.wakeLock.disable();
    this.rec = null;
    this.active = false;
    this.paused = true;
    this.lastTickAt = null;
    this.finalSummary = null;
    this.saveStatus = 'idle';
    this.recovered = false;
    this.companion.restored(undefined);
    this.stravaUpload.reset();
  }

  private readonly keepRide = (event: Event): void => {
    if (event.type === 'visibilitychange' && document.visibilityState !== 'hidden') return;
    if (!this.active || this.paused) return; // a paused ride is already kept as it stands
    this.pump();
    this.checkpoint();
  };

  private readonly saveWhenOnline = (): void => this.retrySave();

  private checkpoint(): void {
    const userId = this.auth.currentUser?.id;
    if (userId && this.rec && this.rec.samples.length > 0) {
      saveCheckpoint({
        ...this.rec.toCheckpoint(userId),
        game: this.companion.read(),
        finished: !!this.finalSummary,
      });
    }
  }

  /**
   * Brings back a ride interrupted by a reload or crash, paused, ready to resume or save. One that
   * was over is saved in the background, and only shown when that fails.
   */
  private restore(userId: string): void {
    if (this.active) return;
    // Another account signed in: the unsaved ride waits in its checkpoint for its own rider.
    if (this.finalSummary) {
      this.reset();
      this.emit();
    }
    const cp = loadCheckpoint(userId);
    if (!cp || cp.history.length === 0 || cp.flatBlocks.length === 0) return;
    this.reset();
    this.rec = WorkoutRecording.fromCheckpoint(cp, (block, s) =>
      this.targetAt(cp.training, block, s),
    );
    this.recovered = true;
    if (cp.finished) {
      this.finalSummary = this.rec.finish();
      this.saveStatus = 'error';
      this.saveLater();
      this.retrySave();
      return;
    }
    this.active = true;
    this.companion.restored(cp.game);
    this.listenToSensors();
    this.emit();
  }

  private emit(): void {
    this.stateSubject.next(this.buildState());
  }

  private buildState(): ActiveSessionState {
    const rec = this.aside ? null : this.rec;
    return {
      training: rec?.training ?? null,
      currentBlockIndex: rec?.blockIndex ?? 0,
      remainingBlockSeconds: rec?.remainingBlockSeconds ?? 0,
      blockElapsedSeconds: rec?.blockElapsed ?? 0,
      elapsedTotalSeconds: rec?.samples.length ?? 0,
      isActive: this.active,
      isPaused: this.active && this.paused,
      flatBlocks: rec?.flatBlocks ?? [],
      history: rec?.samples ?? [],
      blockSummaries: rec?.blockSummaries ?? [],
      finalSummary: this.aside ? null : this.finalSummary,
      scheduledWorkoutId: rec?.scheduledWorkoutId ?? null,
      averages: rec?.session.averages() ?? ZERO_AVERAGES,
      currentBlockAverages: rec?.blockAverages() ?? ZERO_AVERAGES,
      targetWatts: this.active ? (rec?.currentTarget() ?? null) : null,
      intensityPercent: rec?.intensityPercent ?? 100,
      saveStatus: this.saveStatus,
      recovered: this.recovered,
    };
  }
}
