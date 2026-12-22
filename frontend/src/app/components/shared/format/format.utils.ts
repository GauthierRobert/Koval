/**
 * Shared formatting utilities used across multiple components.
 */
import { uiLocale } from '../../../utils/locale.util';

/** Format seconds as "M:SS" (no hours) */
export function formatTimeMS(seconds: number | undefined | null): string {
  if (seconds === undefined || seconds === null) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Format seconds as "H:MM:SS" or "M:SS" if under 1 hour */
export function formatTimeHMS(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * How long something lasts, everywhere in the app: "45 min" ("45m" reads as metres next to a
 * swim), "1h 05m", "2h", "40 s" under a minute.
 * Not for the clock of a recording (formatTimeHMS) nor for intervals. Nothing known: "\u2014".
 */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '\u2014';
  const total = Math.max(0, Math.round(seconds));
  if (total > 0 && total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60); // as the clock 40:40 reads
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

/** Format total seconds as pace "M:SS" */
export function formatPace(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.round(totalSeconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Format total seconds as pace, omitting minutes when 0 → "SSs" instead of "0:SS" */
export function formatPaceCompact(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.round(totalSeconds % 60);
  if (m === 0) return `${s}s`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Format pace with unit based on sport: "4:30/km" or "1:45/100m" */
export function formatPaceWithUnit(secPerUnit: number | null, sport: string): string {
  if (secPerUnit === null) return '\u221E';
  const min = Math.floor(secPerUnit / 60);
  const sec = Math.round(secPerUnit % 60);
  const unit = sport === 'SWIMMING' ? '/100m' : '/km';
  return `${min}:${String(sec).padStart(2, '0')}${unit}`;
}

/** Calculate days from today to a target date string (YYYY-MM-DD) */
export function daysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

/** Calculate weeks from today to a target date string (YYYY-MM-DD) */
export function weeksUntil(dateStr: string): number {
  return Math.ceil(daysUntil(dateStr) / 7);
}

/** A number with a fixed number of decimals, in the UI language ("16.3", "16,3"). */
export function formatFixed(value: number, decimals: number): string {
  return value.toLocaleString(uiLocale(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  });
}

/**
 * A difference or a balance, with its sign: "+3", "\u22122.5" (the real minus sign, as wide as the
 * plus), "0". The sign follows the rounded value, so "\u22120" never shows. Nothing known: "\u2014".
 */
export function formatSigned(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '\u2014';
  const rounded = Number(value.toFixed(decimals));
  const sign = rounded > 0 ? '+' : rounded < 0 ? '\u2212' : '';
  return sign + formatFixed(Math.abs(rounded), decimals);
}
