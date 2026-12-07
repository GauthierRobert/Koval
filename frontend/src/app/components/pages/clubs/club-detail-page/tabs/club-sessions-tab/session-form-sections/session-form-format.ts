import { Sport } from '../../../../../../shared/sport-icon/sport-icon.shapes';

/** Durations offered as one-tap chips in the session dialogs, in minutes. */
export const DURATION_PRESETS = [30, 45, 60, 90, 120, 180] as const;

/** "45 min", "1 h", "1 h 30": short, and the same in English and French. */
export function formatDuration(minutes: number | string | null | undefined): string {
  const total = Number(minutes);
  if (!total || total <= 0) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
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
