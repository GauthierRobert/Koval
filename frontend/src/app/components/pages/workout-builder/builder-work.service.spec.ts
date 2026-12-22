import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Training, WorkoutBlock } from '../../../models/training.model';
import { AuthService } from '../../../services/auth.service';
import { NotationService } from '../../../services/notation.service';
import { TrainingService } from '../../../services/training.service';
import { BuilderStateService } from './builder-state.service';
import { BuilderTextService } from './builder-text.service';
import { BuilderUnitsService } from './builder-units.service';
import { BuilderWorkService } from './builder-work.service';
import { storedSeconds } from './model/builder-metrics';

const block = { type: 'STEADY', durationSeconds: 600, intensityTarget: 70 } as WorkoutBlock;
const stored = {
  id: 't1',
  title: 'Tempo',
  description: '',
  sportType: 'CYCLING',
  trainingType: 'MIXED',
  blocks: [block],
} as unknown as Training;

describe('BuilderWorkService', () => {
  const trainings = {
    getTrainingById: vi.fn(),
    updateTraining: vi.fn(),
    createTraining: vi.fn(),
  };
  const notation = { parse: vi.fn() };
  const auth = { currentUser: { id: 'u1' } };

  /** A page opened afresh, as after a reload. */
  function open(id: string | null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        BuilderStateService,
        BuilderTextService,
        BuilderWorkService,
        { provide: BuilderUnitsService, useValue: { units$: of({ secondsOf: storedSeconds }) } },
        { provide: TrainingService, useValue: trainings },
        { provide: NotationService, useValue: notation },
        { provide: AuthService, useValue: auth },
      ],
    });
    const work = TestBed.inject(BuilderWorkService);
    work.open(id);
    return {
      work,
      state: TestBed.inject(BuilderStateService),
      text: TestBed.inject(BuilderTextService),
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    auth.currentUser.id = 'u1';
    vi.resetAllMocks();
    trainings.getTrainingById.mockReturnValue(of(stored));
  });

  afterEach(() => vi.useRealTimers());

  it('brings back what was not saved after a reload, for that workout and account only', () => {
    open('t1').state.replace([block, block], 'test');
    vi.advanceTimersByTime(300);

    const again = open('t1');
    expect(again.state.blocks).toHaveLength(2);
    expect(again.work.restoredAt()).not.toBeNull();

    expect(open(null).state.blocks).toHaveLength(0);
    auth.currentUser.id = 'u2';
    expect(open('t1').work.restoredAt()).toBeNull();
  });

  it('brings back a text that could not be read', () => {
    notation.parse.mockReturnValue(throwError(() => ({ status: 0 })));
    open(null).text.type('15min W - 3x(10min 95');
    vi.advanceTimersByTime(700);
    expect(open(null).text.unread).toBe('15min W - 3x(10min 95');
  });

  it('opens an older sloping warm-up as a ramp, not as 0 %, without calling it a change', () => {
    const slope = { type: 'WARMUP', durationSeconds: 600, intensityStart: 45, intensityEnd: 70 };
    trainings.getTrainingById.mockReturnValue(of({ ...stored, blocks: [slope] }));
    const { state, work } = open('t1');
    expect(state.blocks[0]).toMatchObject({ type: 'RAMP', intensityStart: 45, intensityEnd: 70 });
    expect(work.hasUnsaved()).toBe(false);
  });

  it('keeps nothing once saved, discarded or left on purpose', () => {
    trainings.updateTraining.mockReturnValue(of(stored));
    const first = open('t1');
    first.state.replace([block, block], 'test');
    vi.advanceTimersByTime(300);
    first.work.save(() => undefined);
    expect(first.work.hasUnsaved()).toBe(false);
    expect(localStorage.length).toBe(0);

    first.state.replace([block], 'test');
    vi.advanceTimersByTime(300);
    expect(localStorage.length).toBe(1);
    first.work.discard();
    expect(first.state.blocks).toHaveLength(2);
    expect(localStorage.length).toBe(0);

    first.state.replace([block], 'test');
    first.work.abandon();
    vi.advanceTimersByTime(300);
    expect(localStorage.length).toBe(0);
  });

  it('keeps the work when saving fails, and says why', () => {
    trainings.createTraining.mockReturnValue(throwError(() => ({ status: 503 })));
    const { work, state } = open(null);
    state.replace([block], 'test');
    const done = vi.fn();
    work.save(done);
    expect(done).not.toHaveBeenCalled();
    expect(work.saving()).toBe(false);
    expect(work.saveError()).toEqual({ status: 503 });
    expect(state.blocks).toHaveLength(1);
    expect(work.hasUnsaved()).toBe(true);
  });

  it('never opens an empty builder over a workout that did not load', () => {
    trainings.getTrainingById.mockReturnValue(throwError(() => ({ status: 503 })));
    const { work } = open('t1');
    expect(work.phase()).toBe('failed');
    trainings.getTrainingById.mockReturnValue(of(stored));
    work.retry();
    expect(work.phase()).toBe('ready');

    trainings.getTrainingById.mockReturnValue(throwError(() => ({ status: 404 })));
    expect(open('t1').work.phase()).toBe('gone');
  });
});
