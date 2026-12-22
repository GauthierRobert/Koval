import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { User } from '../../../../services/auth.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { toDateKey } from '../../../../utils/date.utils';
import { CoachRosterStore } from '../coach-roster.store';
import { CoachWorkoutActionsService } from '../coach-workout-actions.service';
import { WorkoutDialogsComponent } from './workout-dialogs.component';

describe('WorkoutDialogsComponent', () => {
  const ann = { id: 'a', displayName: 'Ann' } as User;
  const workout = {
    id: 'w1',
    athleteId: 'a',
    trainingId: 't1',
    scheduledDate: '2020-01-06',
    status: 'MISSED',
  } as ScheduledWorkout;
  const notifyChanged = vi.fn();
  const finishReplace = vi.fn();
  const show = vi.fn();
  let component: WorkoutDialogsComponent;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [WorkoutDialogsComponent],
      providers: [
        provideTranslateService(),
        {
          provide: CoachRosterStore,
          useValue: {
            findAthlete: (id: string) => (id === 'a' ? ann : undefined),
            exitMultiSelect: vi.fn(),
          },
        },
        { provide: CoachWorkoutActionsService, useValue: { notifyChanged, finishReplace } },
        { provide: ErrorToastService, useValue: { show } },
      ],
    });
    const fixture = TestBed.createComponent(WorkoutDialogsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('selected', ann);
  });

  it('says it when nothing on screen shows the new workout', () => {
    component.assignToOpenAthlete('2026-12-24');
    component.onAssigned();
    expect(show).not.toHaveBeenCalled();
    component.assign([ann]);
    component.onAssigned();
    expect(show).toHaveBeenCalledTimes(1);
    expect(notifyChanged).toHaveBeenCalledTimes(2);
  });

  it('replaces a missed workout from today on, and removes the old one last', () => {
    finishReplace.mockReturnValue(of(undefined));
    component.replace(workout);
    expect(component.assignment()?.date).toBe(toDateKey(new Date()));
    expect(finishReplace).not.toHaveBeenCalled();
    component.onAssigned();
    expect(finishReplace).toHaveBeenCalledWith(workout);
  });

  it('replaces nothing when the dialog is dismissed', () => {
    component.replace(workout);
    component.assignment.set(null);
    component.assign([ann]);
    component.onAssigned();
    expect(finishReplace).not.toHaveBeenCalled();
  });

  it('says that both are planned when the old one could not be removed', () => {
    finishReplace.mockReturnValue(throwError(() => new Error('down')));
    component.replace(workout);
    component.onAssigned();
    expect(show).toHaveBeenCalledWith('COACH_WORKOUT.REPLACE_HALF_DONE');
    expect(notifyChanged).toHaveBeenCalled();
  });
});
