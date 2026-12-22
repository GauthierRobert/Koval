import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkoutActionsComponent } from './workout-actions.component';
import { AuthService, User } from '../../../../services/auth.service';
import { TrainingService } from '../../../../services/training.service';
import { ConfirmDialogService } from '../../confirm-dialog/confirm-dialog.service';
import { Training } from '../../../../models/training.model';

describe('WorkoutActionsComponent', () => {
  const user$ = new BehaviorSubject<User | null>(null);
  let ask: ReturnType<typeof vi.fn>;
  let deleteTraining: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<WorkoutActionsComponent>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    ask = vi.fn();
    deleteTraining = vi.fn(() => of(undefined));
    user$.next({ id: 'u1', role: 'ATHLETE' } as User);
    TestBed.configureTestingModule({
      imports: [WorkoutActionsComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: AuthService, useValue: { user$ } },
        { provide: TrainingService, useValue: { deleteTraining, selectTraining: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    TestBed.overrideComponent(WorkoutActionsComponent, { set: { template: '' } });
    fixture = TestBed.createComponent(WorkoutActionsComponent);
    fixture.componentRef.setInput('training', {
      id: 't1',
      title: 'VO2 max',
      createdBy: 'u1',
    } as Training);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('deletes the workout after the in-app confirmation', async () => {
    ask.mockResolvedValue(true);
    await fixture.componentInstance.deleteTraining();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(deleteTraining).toHaveBeenCalledWith('t1');
  });

  it('keeps the workout when the user cancels', async () => {
    ask.mockResolvedValue(false);
    await fixture.componentInstance.deleteTraining();
    expect(deleteTraining).not.toHaveBeenCalled();
  });

  it('offers sharing to a coach, for their own workouts only', () => {
    const { canShare } = fixture.componentInstance;
    expect(canShare()).toBe(false);
    user$.next({ id: 'u1', role: 'COACH' } as User);
    expect(canShare()).toBe(true);
    user$.next({ id: 'u2', role: 'COACH' } as User);
    expect(canShare()).toBe(false);
  });
});
