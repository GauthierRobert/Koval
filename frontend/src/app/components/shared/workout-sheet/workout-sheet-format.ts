import { StrokeType } from '../../../models/training.model';
import { LegSport } from './workout-sheet.model';

/** Colours and number formats shared by the sheet builder and its views. */
export const SPORT_COLORS: Record<LegSport, string> = {
  SWIMMING: '#06b6d4',
  CYCLING: '#22c55e',
  RUNNING: '#f97316',
};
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
  return `${Math.round(m).toLocaleString('en-US')} m`;
}

export function formatKm(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : formatMeters(m);
}

export function formatMinutes(s: number): string {
  if (s < 3600) return `${Math.round(s / 60)} min`;
  const h = Math.floor(s / 3600);
  return `${h}h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`;
}
