import { Pipe, PipeTransform } from '@angular/core';
import {
  DayStyle,
  formatDayHeader,
  formatDayTime,
  formatTimeOfDay,
  formatWeekRange,
} from '../../../utils/date.utils';

type DateInput = Date | string | null | undefined;

/** `{{ s.scheduledAt | timeOfDay }}` → "6:00 PM" / "18:00". */
@Pipe({ name: 'timeOfDay', standalone: true })
export class TimeOfDayPipe implements PipeTransform {
  transform(value: DateInput): string {
    return formatTimeOfDay(value);
  }
}

/** `{{ w.date | day }}` → "Mon, Mar 5"; `day: 'long'` → "Monday, March 5"; `day: 'year'` adds the year. */
@Pipe({ name: 'day', standalone: true })
export class DayPipe implements PipeTransform {
  transform(value: DateInput, style?: DayStyle): string {
    return formatDayHeader(value, style);
  }
}

/** `{{ s.scheduledAt | dayTime }}` → "Mon, Mar 5 · 6:00 PM" / "lun. 5 mars · 18:00". */
@Pipe({ name: 'dayTime', standalone: true })
export class DayTimePipe implements PipeTransform {
  transform(value: DateInput): string {
    return formatDayTime(value);
  }
}

/** `{{ weekStart | weekRange }}` or `{{ start | weekRange: end }}` → "Dec 21 – 27". */
@Pipe({ name: 'weekRange', standalone: true })
export class WeekRangePipe implements PipeTransform {
  transform(start: DateInput, end?: DateInput): string {
    return formatWeekRange(start, end);
  }
}
