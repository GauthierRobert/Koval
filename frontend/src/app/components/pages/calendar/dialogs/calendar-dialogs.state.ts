import { Injectable, signal } from '@angular/core';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { LinkTarget } from '../link-modal/calendar-link-modal.component';

/** Which calendar dialog is open, and on what. */
@Injectable()
export class CalendarDialogsState {
  /** Day (yyyy-MM-dd) to plan a workout on. */
  readonly addDate = signal<string | null>(null);
  readonly detail = signal<ScheduledWorkout | null>(null);
  readonly move = signal<ScheduledWorkout | null>(null);
  readonly copy = signal<ScheduledWorkout | null>(null);
  readonly link = signal<{ session: SavedSession; target: LinkTarget } | null>(null);
}
