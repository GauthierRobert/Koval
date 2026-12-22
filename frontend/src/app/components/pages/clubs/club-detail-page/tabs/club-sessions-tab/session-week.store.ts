import { computed, inject, Injectable, signal } from '@angular/core';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { buildWeekDays, getMonday, shiftWeek } from './club-session-calendar.utils';
import { isRunningWeek } from './session-agenda.util';

/** The week of club sessions on screen, and the day picked in it. Provided by the sessions tab. */
@Injectable()
export class SessionWeekStore {
  private readonly sessions = inject(ClubSessionService);
  private clubId = '';

  readonly start = signal<Date>(getMonday(new Date()));
  readonly days = computed(() => buildWeekDays(this.start()));
  /** Day picked in the strip to narrow the agenda; null shows the whole week. */
  readonly selectedDay = signal<Date | null>(null);
  readonly isCurrent = computed(() => isRunningWeek(this.days()));

  open(clubId: string): void {
    this.clubId = clubId;
    this.load();
  }

  previous(): void {
    this.show(shiftWeek(this.start(), -1));
  }

  next(): void {
    this.show(shiftWeek(this.start(), 1));
  }

  showToday(): void {
    this.show(new Date());
  }

  /** The week `day` is in. */
  show(day: Date): void {
    this.start.set(getMonday(day));
    this.selectedDay.set(null);
    this.load();
  }

  /** Reloads the week; `day` is where the saved session now is, so that it is on screen. */
  showSaved(day: Date | null): void {
    if (day) {
      const monday = getMonday(day);
      if (monday.getTime() !== this.start().getTime()) this.start.set(monday);
      this.selectedDay.set(day);
    }
    this.load();
  }

  load(): void {
    const from = this.start();
    const to = shiftWeek(from, 1);
    this.sessions.loadSessionsForRange(this.clubId, from.toISOString(), to.toISOString());
  }
}
