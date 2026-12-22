import { Pipe, PipeTransform } from '@angular/core';
import { formatDuration } from './format.utils';

/** `{{ seconds | duration }}`: "1h 05m". See formatDuration. */
@Pipe({ name: 'duration', standalone: true })
export class DurationPipe implements PipeTransform {
  transform(seconds: number | null | undefined): string {
    return formatDuration(seconds);
  }
}
