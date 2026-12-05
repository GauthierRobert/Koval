import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Training } from '../models/training.model';
import { AuthService } from './auth.service';
import { BluetoothService } from './bluetooth.service';
import { DurationEstimationService } from './duration-estimation.service';
import { FtmsOp } from './ftms-control.util';
import { HistoryService } from './history.service';
import { StravaUploadService } from './strava-upload.service';
import { TrainingService } from './training.service';
import { VirtualBluetooth } from './virtual-trainer/virtual-gatt';
import { VirtualHeartRateStrap } from './virtual-trainer/virtual-heart-rate-strap';
import { VirtualSmartTrainer } from './virtual-trainer/virtual-smart-trainer';
import { WorkoutExecutionService } from './workout-execution.service';

/**
 * A whole home-trainer ride with nothing mocked between the workout and the radio: the real
 * execution service and Bluetooth stack drive a virtual FTMS trainer and heart-rate strap
 * byte by byte. Only the backend (saveSession) is stubbed.
 */
const USER = { id: 'rider', ftp: 250 };

const WORKOUT = {
  id: 'w1',
  title: 'Sweet spot',
  sportType: 'CYCLING',
  blocks: [
    { type: 'WARMUP', label: 'Warm-up', durationSeconds: 20, intensityStart: 40, intensityEnd: 60 },
    { type: 'INTERVAL', label: 'SST', durationSeconds: 30, intensityTarget: 90 },
    { type: 'FREE', label: 'Free spin', durationSeconds: 10 },
    { type: 'COOLDOWN', label: 'Cool-down', durationSeconds: 10, intensityTarget: 50 },
  ],
} as unknown as Training;

describe('home-trainer ride (virtual FTMS trainer, end to end)', () => {
  let trainer: VirtualSmartTrainer;
  let strap: VirtualHeartRateStrap;
  let saveSession: ReturnType<typeof vi.fn>;

  const settle = async (work: Promise<unknown>) => {
    let done = false;
    void work.finally(() => (done = true));
    for (let i = 0; i < 20 && !done; i++) await vi.advanceTimersByTimeAsync(20);
    await work;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T18:00:00Z'));
    localStorage.clear();
    Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
    trainer = new VirtualSmartTrainer({ rider: { noiseW: 0, cadence: 90 }, notifyMs: 250 });
    strap = new VirtualHeartRateStrap(() => trainer.physics.heartRate);
    Object.defineProperty(navigator, 'bluetooth', {
      value: new VirtualBluetooth([trainer.device, strap.device]),
      configurable: true,
    });
    saveSession = vi.fn(() => of({ id: 'session-1' }));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user$: new BehaviorSubject(USER), currentUser: USER } },
        { provide: TrainingService, useValue: { currentFtp: null } },
        { provide: HistoryService, useValue: { saveSession } },
        { provide: DurationEstimationService, useValue: { estimateDuration: () => 0 } },
        { provide: StravaUploadService, useValue: { shareRide: vi.fn(), reset: vi.fn() } },
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(BluetoothService).disconnectAll();
    TestBed.resetTestingModule();
    delete (navigator as unknown as Record<string, unknown>)['bluetooth'];
    vi.useRealTimers();
  });

  it('follows the workout targets on the trainer and saves the recorded ride', async () => {
    const bluetooth = TestBed.inject(BluetoothService);
    const execution = TestBed.inject(WorkoutExecutionService);
    await settle(bluetooth.pair('trainer'));
    await settle(bluetooth.pair('heartRate'));

    expect(execution.startWorkout(WORKOUT, 'scheduled-1')).toBe(true);
    execution.resumeWorkout();

    // Warm-up ramp: the target climbs from 40 % to 60 % of FTP, re-sent as it changes.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(trainer.physics.mode).toBe('erg');
    expect(trainer.physics.ergTarget).toBeGreaterThan(100);
    expect(trainer.physics.ergTarget).toBeLessThan(150);

    // Sweet-spot interval: 90 % of 250 W, held by the brake.
    await vi.advanceTimersByTimeAsync(25_000);
    expect(trainer.physics.ergTarget).toBe(225);
    expect(Math.abs(bluetooth.currentMetrics.power - 225)).toBeLessThanOrEqual(3);

    // Pausing releases the load (flat road); resuming puts the target back.
    execution.pauseWorkout();
    await vi.advanceTimersByTimeAsync(2000);
    expect(trainer.physics.mode).toBe('sim');
    execution.resumeWorkout();
    await vi.advanceTimersByTimeAsync(2000);
    expect(trainer.physics).toMatchObject({ mode: 'erg', ergTarget: 225 });

    // Free block: no target, the rider rides at their own effort.
    await vi.advanceTimersByTimeAsync(16_000); // 53 s into the workout
    expect(execution.currentState.flatBlocks[execution.currentState.currentBlockIndex].label).toBe(
      'Free spin',
    );
    expect(trainer.physics.mode).toBe('sim');

    // A radio drop mid-ride: the stack reconnects and restores ERG on its own.
    await vi.advanceTimersByTimeAsync(8000); // cool-down
    trainer.device.dropLink();
    await vi.advanceTimersByTimeAsync(3000);
    expect(trainer.physics).toMatchObject({ mode: 'erg', ergTarget: 125 });

    // Ride to the end: the ride is saved with the recorded data.
    await vi.advanceTimersByTimeAsync(15_000);
    const state = execution.currentState;
    expect(state.isActive).toBe(false);
    expect(state.saveStatus).toBe('saved');
    expect(saveSession).toHaveBeenCalledTimes(1);

    const summary = saveSession.mock.calls[0][0];
    expect(summary.totalDuration).toBe(70);
    expect(summary.history).toHaveLength(70);
    expect(summary.scheduledWorkoutId).toBe('scheduled-1');
    expect(summary.avgPower).toBeGreaterThan(120);
    expect(summary.avgPower).toBeLessThan(220);
    expect(summary.avgHR).toBeGreaterThan(80);
    expect(summary.avgCadence).toBeGreaterThan(80);
    // Released at the end, no load left on the trainer.
    expect(trainer.physics.mode).toBe('sim');
    expect(trainer.log.filter((r) => r.result !== 0x01)).toEqual([]);
    expect(trainer.acceptedOps.filter((op) => op === FtmsOp.RequestControl).length).toBe(2);
  });
});
