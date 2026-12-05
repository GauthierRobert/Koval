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
  let user$: BehaviorSubject<typeof USER | null>;
  const stravaUpload = { shareRide: vi.fn(), reset: vi.fn() };

  function setup(): WorkoutExecutionService {
    TestBed.configureTestingModule({
      providers: [
        { provide: BluetoothService, useValue: bluetooth },
        { provide: AuthService, useValue: { user$, currentUser: USER } },
        { provide: TrainingService, useValue: { currentFtp: null } },
        { provide: HistoryService, useValue: { saveSession } },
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

  it('refuses to replace a ride in progress', () => {
    const svc = setup();
    svc.startWorkout(training());
    svc.resumeWorkout();
    vi.advanceTimersByTime(1000);
    expect(svc.startWorkout({ ...training(), title: 'Other' })).toBe(false);
    expect(svc.currentState.training?.title).toBe('Test');
  });
});
