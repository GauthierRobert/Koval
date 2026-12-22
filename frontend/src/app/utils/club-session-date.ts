import { formatDayHeader, formatDayTime } from './date.utils';

export function formatSessionTime(dateStr: string | null | undefined): string {
  return formatDayTime(dateStr);
}

export function formatGoalDate(dateStr: string | null | undefined): string {
  return formatDayHeader(dateStr) || '—';
}

export function getDaysUntil(dateStr: string | null | undefined): number {
  if (!dateStr) return 0;
  const ts = new Date(dateStr).getTime();
  if (isNaN(ts)) return 0;
  return Math.max(0, Math.ceil((ts - Date.now()) / 86400000));
}
