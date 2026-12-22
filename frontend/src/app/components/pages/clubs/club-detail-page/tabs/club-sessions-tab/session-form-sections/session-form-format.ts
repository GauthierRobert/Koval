import { Sport } from '../../../../../../shared/sport-icon/sport-icon.shapes';
import { formatDuration } from '../../../../../../shared/format/format.utils';

/** Durations offered as one-tap chips in the session dialogs, in minutes. */
export const DURATION_PRESETS = [30, 45, 60, 90, 120, 180] as const;

/** Minutes of the form as the app writes durations; empty when nothing valid is typed. */
export function minutesLabel(minutes: number | string | null | undefined): string {
  const total = Number(minutes);
  return total > 0 ? formatDuration(total * 60) : '';
}

/** Glyph of a session sport (triathlon shares the multi-sport glyph, other sports the gym one). */
export function sessionSportIcon(sport: string | null | undefined): Sport {
  switch (sport) {
    case 'CYCLING':
    case 'RUNNING':
    case 'SWIMMING':
      return sport;
    case 'TRIATHLON':
    case 'BRICK':
      return 'BRICK';
    default:
      return 'GYM';
  }
}
