import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { NEVER, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { CalendarRescheduleModalComponent } from './calendar-reschedule-modal.component';

const workout = { id: 'w1', scheduledDate: '2026-12-23', trainingTitle: 'Ride' };

describe('CalendarRescheduleModalComponent', () => {
  let fixture: ComponentFixture<CalendarRescheduleModalComponent>;
  let modal: CalendarRescheduleModalComponent;
  const closed = vi.fn();
  const picked = vi.fn();
  const text = (): string => document.querySelector('.modal-shell-host')?.textContent ?? '';

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(CalendarRescheduleModalComponent);
    modal = fixture.componentInstance;
    modal.closed.subscribe(closed);
    modal.picked.subscribe(picked);
    fixture.componentRef.setInput('workout', workout as ScheduledWorkout);
    fixture.detectChanges();
  });

  it('says so instead of moving a workout to its own day', () => {
    modal.confirm();
    expect(modal.sameDay()).toBe(true);
    expect(picked).not.toHaveBeenCalled();
    modal.pick('2026-12-24');
    expect(modal.sameDay()).toBe(false);
    expect(picked).toHaveBeenCalledExactlyOnceWith('2026-12-24');
  });

  it('closes once saved, and stays open with the reason when it fails', () => {
    const failure = { status: 503 };
    const save = vi.fn(() => throwError(() => failure));
    fixture.componentRef.setInput('save', save);
    modal.pick('2026-12-24');
    expect(modal.saveError()).toBe(failure);
    expect(modal.saving()).toBe(false);
    expect(closed).not.toHaveBeenCalled();

    fixture.componentRef.setInput('save', () => of(null));
    modal.pick('2026-12-24');
    expect(modal.saveError()).toBeNull();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('saves once, however often a day is pressed', () => {
    const save = vi.fn(() => NEVER);
    fixture.componentRef.setInput('save', save);
    modal.pick('2026-12-24');
    modal.pick('2026-12-25');
    expect(save).toHaveBeenCalledOnce();
  });

  it('leaves the drag tip out where nothing can be dragged', () => {
    expect(text()).toContain('CALENDAR.MOVE_TIP');
    fixture.componentRef.setInput('dragTip', false);
    fixture.detectChanges();
    expect(text()).not.toContain('CALENDAR.MOVE_TIP');
  });
});
