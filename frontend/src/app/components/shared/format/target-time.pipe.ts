import { Pipe, PipeTransform } from '@angular/core';

/**
 * A target time as people say it: "04:45:00" → "4:45:00", "00:42:30" → "42:30". Athletes may type
 * anything ("sub 5h"); other texts are shown unchanged.
 */
export function formatTargetTime(time: string | null | undefined): string {
  const text = time?.trim() ?? '';
  if (!/^\d{1,2}:\d{2}(:\d{2})?$/.test(text)) return text;
  return text.replace(/^0{1,2}:(?=\d{2}:)/, '').replace(/^0(?=\d:)/, '');
}

@Pipe({ name: 'targetTime', standalone: true })
export class TargetTimePipe implements PipeTransform {
  readonly transform = formatTargetTime;
}
