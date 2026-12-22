import { StrokeType } from '../../../models/training.model';
import { uiLocale } from '../../../utils/locale.util';
import { formatFixed } from '../format/format.utils';

/** Colours and number formats shared by the sheet builder and its views. */
export const TRANSITION_COLOR = '#fd79a8';
export const NEUTRAL = '#636e72';

export const STROKE_COLORS: Record<StrokeType, string> = {
  FREESTYLE: '#22d3ee',
  BACKSTROKE: '#60a5fa',
  BREASTSTROKE: '#34d399',
  BUTTERFLY: '#f472b6',
  IM: '#fb923c',
  KICK: '#a3e635',
  PULL: '#818cf8',
  DRILL: '#fbbf24',
  CHOICE: '#94a3b8',
};

export function formatMeters(m: number): string {
  return `${Math.round(m).toLocaleString(uiLocale())} m`;
}

export function formatKm(m: number): string {
  return m >= 1000 ? `${formatFixed(m / 1000, 1)} km` : formatMeters(m);
}
