import { Injectable, signal } from '@angular/core';
import { CalendarClubSession } from '../../../services/calendar.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { SyncProviderId } from '../../../services/workout-sync.service';
import { CalendarEntry } from './calendar.utils';

/** Everything a card or a day can ask the calendar page to do. */
export type CalendarAction =
  | { type: 'open'; entry: CalendarEntry }
  | { type: 'add'; dateKey: string }
  | {
      type: 'complete' | 'skip' | 'unskip' | 'delete' | 'reschedule' | 'copy';
      workout: ScheduledWorkout;
    }
  | { type: 'move' | 'duplicate'; workout: ScheduledWorkout; dateKey: string }
  | { type: 'send'; workout: ScheduledWorkout; providerId: SyncProviderId }
  | { type: 'link-plan' | 'link-club'; session: SavedSession }
  | { type: 'join' | 'leave'; clubSession: CalendarClubSession }
  | { type: 'focus-day'; dateKey: string };

/** Alt (Option on macOS) or Ctrl held while dragging copies the workout instead of moving it. */
export function isCopyGesture(event: { altKey: boolean; ctrlKey: boolean }): boolean {
  return event.altKey || event.ctrlKey;
}

/**
 * Drag-and-drop state shared by the cards and the day cells of one calendar page: the workout
 * being dragged and the day it hovers. Provided by the page, so each page gets its own.
 */
@Injectable()
export class CalendarDragState {
  readonly dragged = signal<ScheduledWorkout | null>(null);
  readonly overKey = signal<string | null>(null);

  start(workout: ScheduledWorkout): void {
    this.dragged.set(workout);
  }

  over(dateKey: string, event: DragEvent): void {
    const workout = this.dragged();
    if (!workout) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = isCopyGesture(event) ? 'copy' : 'move';
    this.overKey.set(dateKey);
  }

  leave(dateKey: string): void {
    if (this.overKey() === dateKey) this.overKey.set(null);
  }

  /**
   * Ends the drag; returns the move (or, with Alt/Ctrl held, the copy) to make, or null when
   * moved onto the day it already was on.
   */
  drop(dateKey: string, event: DragEvent): CalendarAction | null {
    event.preventDefault();
    const workout = this.dragged();
    this.end();
    if (!workout) return null;
    if (isCopyGesture(event)) return { type: 'duplicate', workout, dateKey };
    if (workout.scheduledDate === dateKey) return null;
    return { type: 'move', workout, dateKey };
  }

  end(): void {
    this.dragged.set(null);
    this.overKey.set(null);
  }
}
