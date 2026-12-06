import { Injectable } from '@angular/core';
import { SavedSession } from './history.service';
import { storedSessionLoad } from './training-math.util';
import { toDateKey } from '../utils/date.utils';

const HEADERS = [
  'title',
  'date',
  'sportType',
  'totalDuration',
  'avgPower',
  'avgHR',
  'avgCadence',
  'avgSpeed',
  'tss',
  'intensityFactor',
  'tssSource',
  'rpe',
];

@Injectable({ providedIn: 'root' })
export class CsvExportService {
  /** Exports the sessions with the backend-computed load (TSS, IF and how it was computed). */
  exportSessions(sessions: SavedSession[]): void {
    const rows: string[] = [HEADERS.join(',')];
    for (const s of sessions) {
      const load = storedSessionLoad(s);
      rows.push(
        [
          this.escape(s.title),
          this.escape(this.toIsoDate(s.date)),
          this.escape(s.sportType ?? ''),
          this.numeric(s.totalDuration),
          this.numeric(s.avgPower),
          this.numeric(s.avgHR),
          this.numeric(s.avgCadence),
          this.numeric(s.avgSpeed),
          this.numeric(load.tss),
          this.numeric(load.intensityFactor),
          this.escape(load.source ?? ''),
          this.numeric(s.rpe),
        ].join(','),
      );
    }

    // BOM prefix for Excel UTF-8 compatibility
    const csv = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workout-history-${this.toIsoDate(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private toIsoDate(date: Date | string): string {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '';
    return toDateKey(d);
  }

  private numeric(value: number | null | undefined): string {
    return value == null ? '' : String(value);
  }

  /**
   * RFC 4180: wrap field in double-quotes if it contains comma, quote, or newline.
   * Escape embedded double-quotes by doubling them.
   */
  private escape(value: string): string {
    if (value == null) return '';
    if (/[",\r\n]/.test(value)) {
      return '"' + value.replace(/"/g, '""') + '"';
    }
    return value;
  }
}
