import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../services/auth.service';
import { CoachService } from '../../../services/coach.service';
import { TrainingService } from '../../../services/training.service';
import { PaletteContentService } from './palette-content.service';

describe('PaletteContentService', () => {
  const user$ = new BehaviorSubject<{ id: string } | null>({ id: 'u-1' });
  const isCoach$ = new BehaviorSubject(true);
  const loadAllTrainings = vi.fn();
  const getAthletes = vi.fn();

  beforeEach(() => {
    user$.next({ id: 'u-1' });
    isCoach$.next(true);
    loadAllTrainings.mockReset().mockReturnValue(of([]));
    getAthletes.mockReset().mockReturnValue(of([{ id: 'u-2', displayName: 'Brave Falcon' }]));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user$, isCoach$ } },
        { provide: CoachService, useValue: { getAthletes } },
        {
          provide: TrainingService,
          useValue: { trainings$: of([{ id: 't-1', title: 'Sweet spot 3x12' }]), loadAllTrainings },
        },
      ],
    });
  });

  it('lists the athletes of a coach and the workouts, each with the page it opens', () => {
    const service = TestBed.inject(PaletteContentService);
    service.load();
    expect(service.entries().map((e) => [e.label, e.commands, e.queryParams])).toEqual([
      ['Brave Falcon', ['/coach'], { athleteId: 'u-2' }],
      ['Sweet spot 3x12', ['/trainings', 't-1'], undefined],
    ]);
  });

  it('asks once, and again after a failure', () => {
    const service = TestBed.inject(PaletteContentService);
    service.load();
    service.load();
    expect(loadAllTrainings).toHaveBeenCalledTimes(1);

    user$.next({ id: 'u-3' });
    loadAllTrainings.mockReturnValueOnce(throwError(() => new Error('down')));
    service.load();
    service.load();
    expect(loadAllTrainings).toHaveBeenCalledTimes(3);
  });

  it('forgets the athletes when the account changes, and asks none for an athlete', () => {
    const service = TestBed.inject(PaletteContentService);
    service.load();
    isCoach$.next(false);
    user$.next({ id: 'u-3' });
    service.load();
    expect(getAthletes).toHaveBeenCalledTimes(1);
    expect(service.entries().map((e) => e.id)).toEqual(['training:t-1']);
  });
});
