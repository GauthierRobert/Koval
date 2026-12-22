import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Training } from '../models/training.model';
import { AuthService } from './auth.service';
import { BluetoothService, LiveMetrics } from './bluetooth.service';
import { DurationEstimationService } from './duration-estimation.service';
import { HistoryService } from './history.service';
import { StravaUploadService } from './strava-upload.service';
import { TrainingService } from './training.service';
import { WorkoutExecutionService } from './workout-execution.service';
import { loadCheckpoint } from './workout-recovery.util';

const USER = { id: 'u1', ftp: 200 };

function training(): Training {
  return {
    id: 't1',
    title: 'Test',
    sportType: 'CYCLING',
    blocks: [
      { type: 'STEADY', label: 'Warm', durationSeconds: 3, intensityTarget: 50 },
      { type: 'RAMP', label: 'Ramp', durationSeconds: 4, intensityStart: 50, intensityEnd: 100 },
      { type: 'FREE', label: 'Free', durationSeconds: 2 },
    ],
  } as unknown as Training;
}

describe('WorkoutExecutionService', () => {
  let metrics: BehaviorSubject<LiveMetrics>;
  let bluetooth: {
    metrics$: BehaviorSubject<LiveMetrics>;
    currentMetrics: LiveMetrics;
    setTargetPower: ReturnType<typeof vi.fn>;
  };
  let saveSession: ReturnType<typeof vi.fn>;
  const reload = vi.fn();
  let user$: BehaviorSubject<typeof USER | null>;
  const stravaUpload = { shareRide: vi.fn(), reset: vi.fn() };

  function setup(): WorkoutExecutionService {
    TestBed.configureTestingModule({
      providers: [
        { provide: BluetoothService, useValue: bluetooth },
        { provide: AuthService, useValue: { user$, currentUser: USER } },
        { provide: TrainingService, useValue: { currentFtp: null } },
        { provide: HistoryService, useValue: { saveSession, reload } },
        { provide: DurationEstimationService, useValue: { estimateDuration: () => 0 } },
        { provide: StravaUploadService, useValue: stravaUpload },
      ],
    });
    return TestBed.inject(WorkoutExecutionService);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T10:00:00Z'));
    localStorage.clear();
    metrics = new BehaviorSubject<LiveMetrics>({
      power: 150,
      cadence: 90,
      speed: 36,
      heartRate: 140,
      timestamp: new Date(),
    });
    bluetooth = {
      metrics$: metrics,
      get currentMetrics() {
        return metrics.value;
      },
      setTargetPower: vi.fn(),
      hasLiveSource: true,
      toggleDeviceManager: vi.fn(),
    } as never;
    saveSession = vi.fn(() => of({ id: 's1' }));
    user$ = new BehaviorSubject<typeof USER | null>(USER);
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('records one sample per second and sends ERG targets from the athlete FTP', () => {
    const svc = setup();
    svc.startWorkout(training());
    expect(svc.currentState.isPaused).toBe(true);
    svc.resumeWorkout();
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(100); // 50% of 200 W

    vi.advanceTimersByTime(3000);
    const s = svc.currentState;
    expect(s.history).toHaveLength(3);
    expect(s.currentBlockIndex).toBe(1); // ramp starts
    expect(s.blockSummaries[0]).toMatchObject({
      label: 'Warm',
      durationSeconds: 3,
      targetPower: 100,
    });
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(100); // ramp at 50%

    vi.advanceTimersByTime(2000);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(150); // halfway up the ramp
  });

  it('catches up seconds missed while timers were throttled', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    // Simulate a hidden tab: the clock does not fire, only time moves; a BLE update pumps.
    vi.setSystemTime(Date.now() + 5000);
    metrics.next({ ...metrics.value });
    expect(svc.currentState.history).toHaveLength(5);
    const ts = svc.currentState.history.map((m) => new Date(m.timestamp).getTime());
    expect(ts[1] - ts[0]).toBe(1000);
  });

  it('auto-pauses after a long suspend instead of inventing samples', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.setSystemTime(Date.now() + 10 * 60_000);
    metrics.next({ ...metrics.value });
    expect(svc.currentState.isPaused).toBe(true);
    expect(svc.currentState.history).toHaveLength(0);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(null);
  });

  it('finishes at the last block, builds the summary in m/s and saves it', () => {
    const svc = setup();
    svc.startWorkout(training(), 'sched-1');
    svc.resumeWorkout();
    vi.advanceTimersByTime(9000);
    const s = svc.currentState;
    expect(s.isActive).toBe(false);
    expect(s.finalSummary).toMatchObject({
      totalDuration: 9,
      avgPower: 150,
      avgSpeed: 10,
      scheduledWorkoutId: 'sched-1',
    });
    expect(s.finalSummary!.blockSummaries.map((b) => b.durationSeconds)).toEqual([3, 4, 2]);
    expect(s.finalSummary!.blockSummaries[2].targetPower).toBe(0); // FREE block
    expect(saveSession).toHaveBeenCalledOnce();
    expect(s.saveStatus).toBe('saved');
    expect(loadCheckpoint(USER.id)).toBeNull();
    // Once saved (FIT included), the ride is sent to Strava.
    expect(stravaUpload.shareRide).toHaveBeenCalledWith('s1');
  });

  it('keeps the ride for a retry when saving fails', () => {
    saveSession.mockReturnValueOnce(throwError(() => new Error('offline')));
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(2000);
    svc.stopWorkout();
    expect(svc.currentState.saveStatus).toBe('error');
    expect(loadCheckpoint(USER.id)?.history).toHaveLength(2);
    svc.retrySave();
    expect(svc.currentState.saveStatus).toBe('saved');
  });

  describe('a ride that is not saved', () => {
    const offline = () => throwError(() => new Error('offline'));
    const ride = () => {
      stravaUpload.shareRide.mockClear();
      const svc = setup();
      svc.startWorkout(training());
      svc.resumeWorkout();
      vi.advanceTimersByTime(2000);
      svc.stopWorkout();
      return svc;
    };

    it('stays kept, and off Strava, while its second-by-second data is missing', () => {
      saveSession.mockReturnValueOnce(of({ id: 's1', detailsMissing: true }));
      const svc = ride();
      expect(svc.currentState.saveStatus).toBe('partial');
      expect(loadCheckpoint(USER.id)?.history).toHaveLength(2);
      expect(stravaUpload.shareRide).not.toHaveBeenCalled();

      svc.retrySave();
      expect(svc.currentState.saveStatus).toBe('saved');
      expect(stravaUpload.shareRide).toHaveBeenCalledWith('s1');
      expect(loadCheckpoint(USER.id)).toBeNull();
    });

    it('is saved when the server already has it', () => {
      saveSession.mockReturnValueOnce(
        throwError(() => ({ status: 400, error: { code: 'SESSION_DUPLICATE' } })),
      );
      const svc = ride();
      expect(svc.currentState.saveStatus).toBe('saved');
      expect(reload).toHaveBeenCalled();
    });

    it('is not replaced by a new ride, and goes only when given up', () => {
      saveSession.mockImplementation(offline);
      const svc = ride();
      expect(svc.startWorkout(training())).toBe(false);
      expect(svc.currentState.finalSummary?.totalDuration).toBe(2);

      svc.closeSummary();
      expect(loadCheckpoint(USER.id)).toBeNull();
      expect(svc.startWorkout(training())).toBe(true);
    });

    it('is saved as soon as the network is back', () => {
      saveSession.mockImplementationOnce(offline);
      const svc = ride();
      dispatchEvent(new Event('online'));
      expect(svc.currentState.saveStatus).toBe('saved');
    });

    it('leaves the screen with "Save later", is tried again, and comes back on demand', () => {
      saveSession.mockImplementation(offline);
      const svc = ride();
      svc.saveLater();
      expect(svc.currentState).toMatchObject({ finalSummary: null, training: null });
      vi.advanceTimersByTime(60_000);
      expect(saveSession).toHaveBeenCalledTimes(2);
      expect(loadCheckpoint(USER.id)?.history).toHaveLength(2);

      // Another ride cannot start over it: its summary says why.
      expect(svc.startWorkout(training())).toBe(false);
      expect(svc.currentState).toMatchObject({ saveStatus: 'error' });
      expect(svc.currentState.finalSummary?.totalDuration).toBe(2);

      svc.saveLater();
      saveSession.mockImplementation(() => of({ id: 's1' }));
      vi.advanceTimersByTime(60_000);
      expect(svc.currentState).toMatchObject({ finalSummary: null, saveStatus: 'idle' });
      expect(loadCheckpoint(USER.id)).toBeNull();
      vi.advanceTimersByTime(120_000);
      expect(saveSession).toHaveBeenCalledTimes(3);
    });
  });

  describe('a finished ride not saved before the app closed', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const offline = () => throwError(() => new Error('offline'));

    function closeUnsaved(): void {
      saveSession.mockImplementation(offline);
      const svc = setup();
      svc.startWorkout(training());
      svc.resumeWorkout();
      vi.advanceTimersByTime(5000);
      svc.stopWorkout();
      expect(svc.currentState.saveStatus).toBe('error');
      TestBed.resetTestingModule();
      saveSession.mockClear();
    }

    it('is saved on the next visit, days later, dated when it was ridden', () => {
      closeUnsaved();
      vi.advanceTimersByTime(5 * DAY);
      saveSession.mockImplementation(() => of({ id: 's1' }));
      const svc = setup();
      expect(saveSession).toHaveBeenCalledTimes(1);
      const [summary, , completedAt] = saveSession.mock.calls[0];
      expect(summary).toMatchObject({ totalDuration: 5 });
      expect(summary.blockSummaries).toHaveLength(2);
      expect(completedAt).toEqual(new Date('2026-06-01T10:00:05Z'));
      expect(svc.currentState).toMatchObject({ isActive: false, finalSummary: null });
      expect(loadCheckpoint(USER.id)).toBeNull();
    });

    it('shows its summary, once, when it still cannot be saved', () => {
      closeUnsaved();
      const svc = setup();
      expect(svc.currentState).toMatchObject({ isActive: false, saveStatus: 'error' });
      expect(svc.currentState.finalSummary?.totalDuration).toBe(5);
      svc.saveLater();
      vi.advanceTimersByTime(120_000);
      expect(svc.currentState.finalSummary).toBeNull();
      expect(loadCheckpoint(USER.id)?.history).toHaveLength(5);
    });

    it('is not saved for somebody else', () => {
      closeUnsaved();
      user$.next({ id: 'u2', ftp: 200 });
      expect(setup().currentState.finalSummary).toBeNull();
      expect(saveSession).not.toHaveBeenCalled();
      expect(loadCheckpoint(USER.id)?.history).toHaveLength(5);
    });

    it('leaves the screen when somebody else signs in', () => {
      closeUnsaved();
      const svc = setup();
      user$.next({ id: 'u2', ftp: 200 });
      expect(svc.currentState.finalSummary).toBeNull();
      vi.advanceTimersByTime(120_000);
      expect(saveSession).toHaveBeenCalledTimes(1);
    });

    it('is dropped after a week', () => {
      closeUnsaved();
      vi.advanceTimersByTime(8 * DAY);
      expect(setup().currentState.finalSummary).toBeNull();
      expect(saveSession).not.toHaveBeenCalled();
    });
  });

  it('archives a skipped block with the time actually ridden', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(1000);
    svc.skipBlock();
    expect(svc.currentState.blockSummaries[0]).toMatchObject({ label: 'Warm', durationSeconds: 1 });
    expect(svc.currentState.currentBlockIndex).toBe(1);
  });

  it('discards without saving', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(2000);
    svc.pauseWorkout();
    svc.discardWorkout();
    expect(svc.currentState.isActive).toBe(false);
    expect(saveSession).not.toHaveBeenCalled();
    expect(loadCheckpoint(USER.id)).toBeNull();
  });

  it('restores an interrupted ride, paused, after a reload', () => {
    const first = setup();
    first.startWorkout(training());
    first.resumeWorkout();
    vi.advanceTimersByTime(5000);
    first.pauseWorkout();
    TestBed.resetTestingModule();

    const second = setup();
    const s = second.currentState;
    expect(s).toMatchObject({ isActive: true, isPaused: true, recovered: true });
    expect(s.history).toHaveLength(5);
    expect(s.currentBlockIndex).toBe(1);
    expect(s.blockElapsedSeconds).toBe(2);
    second.resumeWorkout();
    vi.advanceTimersByTime(4000);
    expect(second.currentState.finalSummary?.totalDuration).toBe(9);
  });

  it('keeps the ride to the second when the page is reloaded or put away', () => {
    const first = setup();
    first.startWorkout(training());
    first.resumeWorkout();
    vi.advanceTimersByTime(4000);
    expect(loadCheckpoint(USER.id)).toBeNull(); // between two timed checkpoints
    window.dispatchEvent(new Event('pagehide'));
    expect(loadCheckpoint(USER.id)?.history).toHaveLength(4);
    TestBed.resetTestingModule();

    const second = setup();
    expect(second.currentState).toMatchObject({ isActive: true, isPaused: true, recovered: true });
    expect(second.currentState.history).toHaveLength(4);
    second.resumeWorkout();
    vi.advanceTimersByTime(2000);
    // A page that is only shown again writes nothing; one that is hidden does.
    document.dispatchEvent(new Event('visibilitychange'));
    expect(loadCheckpoint(USER.id)?.history).toHaveLength(4);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(loadCheckpoint(USER.id)?.history).toHaveLength(6);
    vi.restoreAllMocks();
  });

  it('keeps what the ride screen keeps with the checkpoint and hands it back once after a reload', () => {
    const first = setup();
    first.startWorkout(training());
    let place = { km: 0 };
    first.companion.keep(() => place);
    first.resumeWorkout();
    vi.advanceTimersByTime(2000);
    place = { km: 1.2 };
    first.pauseWorkout();
    expect(loadCheckpoint(USER.id)?.game).toEqual({ km: 1.2 });
    // Nothing is handed over while the screen that keeps it is there.
    expect(first.companion.take()).toBeUndefined();
    TestBed.resetTestingModule();

    const second = setup();
    expect(second.currentState.recovered).toBe(true);
    // Until the screen is back, the checkpoint keeps what it held.
    second.resumeWorkout();
    vi.advanceTimersByTime(1000);
    second.pauseWorkout();
    expect(loadCheckpoint(USER.id)?.game).toEqual({ km: 1.2 });
    expect(second.companion.take()).toEqual({ km: 1.2 });
    expect(second.companion.take()).toBeUndefined();
  });

  it('hands the kept state to a screen that comes back during the ride, never after it', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    svc.companion.keep(() => ({ km: 3 }));
    vi.advanceTimersByTime(2000);
    // The screen goes away mid-ride and comes back: it finds what it kept last.
    svc.companion.keep(null);
    expect(svc.companion.take()).toEqual({ km: 3 });
    svc.companion.keep(() => ({ km: 4 }));
    // The ride ends and is saved: its checkpoint goes, and so does what was kept with it.
    vi.advanceTimersByTime(7000);
    expect(svc.currentState.saveStatus).toBe('saved');
    expect(loadCheckpoint(USER.id)).toBeNull();
    svc.companion.keep(null);
    expect(svc.companion.take()).toBeUndefined();
  });

  it('drops the kept state with a discarded ride, and survives a screen that fails to tell it', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.companion.keep(() => {
      throw new Error('no state');
    });
    svc.resumeWorkout();
    vi.advanceTimersByTime(2000);
    svc.pauseWorkout();
    const cp = loadCheckpoint(USER.id);
    expect(cp?.history).toHaveLength(2);
    expect(cp?.game).toBeUndefined();
    svc.companion.keep(() => ({ km: 5 }));
    svc.discardWorkout();
    svc.companion.keep(null);
    expect(svc.companion.take()).toBeUndefined();
    expect(loadCheckpoint(USER.id)).toBeNull();
  });

  it('scales the rest of the ride with the intensity adjustment and records adjusted targets', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(1000); // 1 s at 100 W
    svc.adjustIntensity(5);
    svc.adjustIntensity(5);
    expect(svc.currentState.intensityPercent).toBe(110);
    expect(svc.currentState.targetWatts).toBe(110);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(110);
    vi.advanceTimersByTime(2000); // 2 s at 110 W
    expect(svc.currentState.blockSummaries[0].targetPower).toBe(107); // (100 + 2 × 110) / 3
    vi.advanceTimersByTime(2000);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(165); // ramp halfway: 150 × 1.1

    svc.adjustIntensity(-100);
    expect(svc.currentState.intensityPercent).toBe(50); // clamped
    svc.resetIntensity();
    expect(svc.currentState.intensityPercent).toBe(100);
    svc.pauseWorkout();
    expect(loadCheckpoint(USER.id)?.intensityPercent).toBe(100);
  });

  it('keeps the intensity adjustment across a reload', () => {
    const first = setup();
    first.startWorkout(training());
    first.resumeWorkout();
    first.adjustIntensity(-10);
    vi.advanceTimersByTime(1000);
    first.pauseWorkout();
    TestBed.resetTestingModule();

    const second = setup();
    expect(second.currentState.intensityPercent).toBe(90);
    second.resumeWorkout();
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(90);
  });

  it('extends the current block by a minute; a ramp then holds its end value', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(3000); // into the ramp
    svc.extendBlock(4);
    expect(svc.currentState.flatBlocks[1].durationSeconds).toBe(8);
    expect(svc.currentState.remainingBlockSeconds).toBe(8);
    vi.advanceTimersByTime(2000);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(150); // same slope as planned
    vi.advanceTimersByTime(4000);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(200); // ramp end, held
    expect(svc.currentState.currentBlockIndex).toBe(1);
    vi.advanceTimersByTime(2000);
    expect(svc.currentState.currentBlockIndex).toBe(2);
    expect(svc.currentState.blockSummaries[1].durationSeconds).toBe(8);
  });

  it('goes back to the start of the previous block, keeping what was recorded', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(5000); // 3 s warm-up + 2 s of ramp
    svc.previousBlock();
    const s = svc.currentState;
    expect(s.currentBlockIndex).toBe(0);
    expect(s.blockElapsedSeconds).toBe(0);
    expect(s.history).toHaveLength(5);
    expect(s.blockSummaries.map((b) => [b.label, b.durationSeconds])).toEqual([
      ['Warm', 3],
      ['Ramp', 2],
    ]);
    expect(bluetooth.setTargetPower).toHaveBeenLastCalledWith(100);
    svc.previousBlock(); // already first: restarts it
    expect(svc.currentState.currentBlockIndex).toBe(0);
  });

  it('refuses to replace a ride in progress', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(1000);
    expect(svc.startWorkout({ ...training(), title: 'Other' })).toBe(false);
    expect(svc.currentState.training?.title).toBe('Test');
  });
});
