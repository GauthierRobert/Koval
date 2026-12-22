import { TestBed } from '@angular/core/testing';
import { ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject, firstValueFrom, NEVER, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Training } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { AIActionService } from '../../../services/ai-action.service';
import { CalendarService } from '../../../services/calendar.service';
import { ClubService } from '../../../services/club.service';
import { ClubSessionService } from '../../../services/club-session.service';
import { CoachService } from '../../../services/coach.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { TrainingService } from '../../../services/training.service';
import { ZoneService } from '../../../services/zone.service';
import { LoadPhase } from '../../../utils/loadable.util';
import { TrainingActionModalComponent } from './training-action-modal.component';

const ride = { id: 't1', title: 'Sweet spot', sportType: 'CYCLING' } as Training;
const run = { id: 't2', title: 'Tempo', sportType: 'RUNNING' } as Training;

describe('TrainingActionModalComponent', () => {
  let fixture: ComponentFixture<TrainingActionModalComponent>;
  let modal: TrainingActionModalComponent;
  let trainings$: BehaviorSubject<Training[]>;
  let phase$: BehaviorSubject<LoadPhase>;
  const calendar = { scheduleWorkout: vi.fn() };
  const coach = { assignTraining: vi.fn() };
  const ai = { executeAction: vi.fn() };
  const toast = { show: vi.fn(), dismissMessage: vi.fn() };

  function open(inputs: Partial<TrainingActionModalComponent>): void {
    for (const [name, value] of Object.entries({ ...inputs, isOpen: true })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }
  const submit = async (): Promise<void> => {
    modal.submit(await firstValueFrom(modal.vm$));
    fixture.detectChanges();
  };
  /** The dialog lives under <body>, not in the fixture. */
  const text = (): string => document.querySelector('.modal-shell-host')?.textContent ?? '';

  beforeEach(() => {
    vi.resetAllMocks();
    trainings$ = new BehaviorSubject([ride, run]);
    phase$ = new BehaviorSubject<LoadPhase>('ready');
    calendar.scheduleWorkout.mockReturnValue(of({ id: 'sw-1' }));
    TestBed.configureTestingModule({
      imports: [TrainingActionModalComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: CalendarService, useValue: calendar },
        { provide: CoachService, useValue: coach },
        { provide: AIActionService, useValue: ai },
        { provide: ErrorToastService, useValue: toast },
        { provide: ClubSessionService, useValue: {} },
        { provide: ClubService, useValue: { groups$: of([]), groupsPhase$: of('ready') } },
        { provide: ZoneService, useValue: { getMyZoneSystems: () => of([]) } },
        {
          provide: TrainingService,
          useValue: {
            trainings$,
            trainingsPhase$: phase$,
            loadAllTrainings: () => trainings$,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TrainingActionModalComponent);
    modal = fixture.componentInstance;
  });

  it('says what is missing instead of greying the button', async () => {
    open({ mode: 'self-schedule', preselectedDate: '2026-12-24' });
    expect(text()).not.toContain('TRAINING_ACTION.NEED_WORKOUT');
    await submit();
    expect(text()).toContain('TRAINING_ACTION.NEED_WORKOUT');
    expect(calendar.scheduleWorkout).not.toHaveBeenCalled();

    modal.form.toggleTraining(ride);
    fixture.detectChanges();
    expect(text()).not.toContain('TRAINING_ACTION.NEED_WORKOUT');
  });

  it('schedules the workout, says when, and closes', async () => {
    const completed = vi.fn();
    const closed = vi.fn();
    modal.completed.subscribe(completed);
    modal.closed.subscribe(closed);
    open({ mode: 'self-schedule', preselectedDate: '2026-12-24' });
    modal.form.toggleTraining(ride);
    await submit();
    expect(calendar.scheduleWorkout).toHaveBeenCalledExactlyOnceWith('t1', '2026-12-24', undefined);
    expect(completed).toHaveBeenCalledWith({ success: true, scheduledWorkoutId: 'sw-1' });
    expect(closed).toHaveBeenCalledOnce();
    expect(toast.show).toHaveBeenCalledWith('TRAINING_ACTION.SUCCESS_SCHEDULED', 'success');
  });

  it('stays open with the choices and the reason when it fails', async () => {
    calendar.scheduleWorkout.mockReturnValue(throwError(() => ({ status: 503 })));
    const closed = vi.fn();
    modal.closed.subscribe(closed);
    open({ mode: 'self-schedule', preselectedDate: '2026-12-24' });
    modal.form.toggleTraining(run);
    modal.form.notes.set('easy');
    await submit();
    expect(closed).not.toHaveBeenCalled();
    expect(modal.loading()).toBe(false);
    expect(modal.failure()).toEqual({ status: 503 });
    expect([modal.form.trainingId(), modal.form.notes()]).toEqual(['t2', 'easy']);
  });

  it('sends once, however often it is pressed', async () => {
    calendar.scheduleWorkout.mockReturnValue(NEVER);
    open({ mode: 'self-schedule', preselectedDate: '2026-12-24' });
    modal.form.toggleTraining(ride);
    await submit();
    await submit();
    expect(calendar.scheduleWorkout).toHaveBeenCalledOnce();
  });

  it('does not call a library empty while it loads or when it failed', () => {
    trainings$.next([]);
    phase$.next('loading');
    open({ mode: 'self-schedule' });
    expect(text()).not.toContain('TRAINING_ACTION.EMPTY_NO_TRAININGS');
    phase$.next('failed');
    fixture.detectChanges();
    expect(text()).toContain('TRAINING_ACTION.LIBRARY_FAILED');
    phase$.next('ready');
    fixture.detectChanges();
    expect(text()).toContain('TRAINING_ACTION.EMPTY_NO_TRAININGS');
  });

  it('asks for an athlete before assigning', async () => {
    open({ mode: 'coach-assign', preselectedDate: '2026-12-24', preselectedAthletes: [] });
    modal.form.toggleTraining(ride);
    await submit();
    expect(modal.missing()).toBe('athlete');
    expect(coach.assignTraining).not.toHaveBeenCalled();
  });

  it('names the athletes it assigns to', () => {
    const preselectedAthletes = ['Ann', 'Bob', 'Cleo', 'Dan'].map(
      (displayName) => ({ id: displayName, displayName }) as User,
    );
    open({ mode: 'coach-assign', preselectedAthletes });
    expect(modal.modalSubtitle).toBe('Ann, Bob, Cleo +1');
    expect(modal.form.athleteIds()).toHaveLength(4);
  });

  it('goes on with the workout it generated', async () => {
    ai.executeAction.mockReturnValue(of({ success: true, content: '' }));
    trainings$.next([ride]);
    open({ mode: 'self-schedule', preselectedDate: '2026-12-24' });
    modal.setTab('ai');
    modal.form.prompt.set('60 min tempo run');
    const vm = await firstValueFrom(modal.vm$);
    trainings$.next([ride, run]);
    modal.submit(vm);
    expect(modal.tab()).toBe('select');
    expect(modal.form.trainingId()).toBe('t2');
  });

  it('takes a title that says more than the mode', () => {
    open({ mode: 'coach-assign', title: 'Replace the workout' });
    expect(text()).toContain('Replace the workout');
    expect(text()).not.toContain('MODAL_TITLE_ASSIGN_WORKOUT');
  });
});
