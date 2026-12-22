import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnChanges,
  OnInit,
  SimpleChanges,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { toDateKey } from '../../../../../../../utils/date.utils';
import { DAYS_OF_WEEK, SessionFormPayload } from '../session-form-mapper';
import { SessionFormProblems } from '../session-form-problems';
import { DURATION_PRESETS, formatDuration } from './session-form-format';

interface DayOption {
  /** `YYYY-MM-DD` for a one-off session, `MONDAY`… for a weekly one. */
  value: string;
  date: Date;
}

/**
 * "When" block shared by every session dialog.
 * - `once`: a strip of the next 7 days (or any date), a start time → `form.scheduledAt`.
 * - `weekly`: a weekday strip, a start time and an optional end date → `form.dayOfWeek` / `timeOfDay` / `endDate`.
 * Both offer duration presets → `form.durationMinutes`.
 */
@Component({
  selector: 'app-session-when-section',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslatePipe, IconComponent],
  templateUrl: './session-when-section.component.html',
  styleUrl: '../session-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionWhenSectionComponent implements OnInit, OnChanges {
  @Input({ required: true }) form!: SessionFormPayload;
  @Input() mode: 'once' | 'weekly' = 'once';
  @Input() problems: SessionFormProblems = {};

  readonly durationPresets = DURATION_PRESETS;
  readonly formatDuration = formatDuration;

  days: DayOption[] = [];
  todayKey = '';
  /** Date and time of a one-off session, kept apart until both are known. */
  date = '';
  time = '';

  ngOnInit(): void {
    this.days = this.mode === 'weekly' ? this.weekdays() : this.nextDays();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['form']) {
      const [date = '', time = ''] = String(this.form['scheduledAt'] ?? '').split('T');
      this.date = date;
      this.time = time.slice(0, 5);
    }
  }

  get selectedDay(): string {
    return this.mode === 'weekly' ? (this.form['dayOfWeek'] ?? '') : this.date;
  }

  pickDay(value: string): void {
    if (this.mode === 'weekly') {
      this.form['dayOfWeek'] = value;
    } else {
      this.setDate(value);
    }
  }

  setDate(date: string): void {
    this.date = date;
    this.syncScheduledAt();
  }

  setTime(time: string): void {
    if (this.mode === 'weekly') {
      this.form['timeOfDay'] = time;
      return;
    }
    this.time = time;
    this.syncScheduledAt();
  }

  pickDuration(minutes: number): void {
    this.form['durationMinutes'] = Number(this.form['durationMinutes']) === minutes ? '' : minutes;
  }

  isDuration(minutes: number): boolean {
    return Number(this.form['durationMinutes']) === minutes;
  }

  private syncScheduledAt(): void {
    // Kept in the form too, so that it can say which half is missing.
    this.form['date'] = this.date;
    this.form['startTime'] = this.time;
    this.form['scheduledAt'] = this.date && this.time ? `${this.date}T${this.time}` : '';
  }

  private nextDays(): DayOption[] {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    this.todayKey = toDateKey(today);
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      return { value: toDateKey(date), date };
    });
  }

  private weekdays(): DayOption[] {
    // 1 January 2024 is a Monday: only the weekday names are read from these dates.
    return DAYS_OF_WEEK.map((value, i) => ({ value, date: new Date(2024, 0, 1 + i) }));
  }
}
