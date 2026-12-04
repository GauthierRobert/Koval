import { BlockSummary, SessionSummary } from '../../../services/workout-execution.service';
import FitParser from 'fit-file-parser';

/** Local shim for `fit-file-parser`'s output (ParsedFit isn't re-exported). */
type ParsedFitData = Parameters<Parameters<FitParser['parse']>[1]>[1];
type RawFitLap = NonNullable<NonNullable<ParsedFitData>['laps']>[number];

const SPORT_MAP: Record<string, SessionSummary['sportType']> = {
  cycling: 'CYCLING',
  running: 'RUNNING',
  swimming: 'SWIMMING',
};

/** A parsed FIT activity: its summary plus when it actually finished (not when it was uploaded). */
export interface ParsedFitActivity {
  summary: SessionSummary;
  completedAt?: Date;
}

type FitTime = Date | string | number | undefined | null;

function toDate(value: FitTime): Date | undefined {
  if (value === undefined || value === null) return undefined;
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? undefined : d;
}

/**
 * End of the activity from the FIT session: its own timestamp, else start + elapsed time.
 * Undefined when the file carries no usable time (the server then uses the upload time).
 */
export function fitCompletedAt(session: {
  timestamp?: FitTime;
  start_time?: FitTime;
  total_elapsed_time?: number;
  total_timer_time?: number;
}): Date | undefined {
  const end = toDate(session.timestamp);
  if (end) return end;
  const start = toDate(session.start_time);
  if (!start) return undefined;
  const seconds = session.total_elapsed_time ?? session.total_timer_time ?? 0;
  return new Date(start.getTime() + seconds * 1000);
}

export function parseFitToSession(
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ParsedFitActivity> {
  return new Promise((resolve, reject) => {
    const parser = new FitParser({ force: true, mode: 'list' });

    parser.parse(buffer, (error, data) => {
      if (error || !data) {
        reject(new Error(error || 'Empty FIT parse result'));
        return;
      }

      const session = data.sessions?.[0];
      if (!session) {
        reject(new Error('No session found in FIT file'));
        return;
      }

      const blockSummaries: BlockSummary[] = (data.laps || []).map((lap: RawFitLap, i: number) => ({
        label: `Lap ${i + 1}`,
        durationSeconds: Math.round(lap.total_elapsed_time || 0),
        targetPower: 0,
        actualPower: Math.round(lap.avg_power || 0),
        actualCadence: Math.round(lap.avg_cadence || 0),
        actualHR: Math.round(lap.avg_heart_rate || 0),
        type: 'STEADY',
      }));

      const name = fileName
        .replace(/\.fit$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();

      const summary: SessionSummary = {
        title: name || 'Uploaded Session',
        totalDuration: Math.round(session.total_elapsed_time || session.total_timer_time || 0),
        avgPower: Math.round(session.avg_power || 0),
        avgHR: Math.round(session.avg_heart_rate || 0),
        avgCadence: Math.round(session.avg_cadence || 0),
        avgSpeed: session.avg_speed || 0,
        sportType: SPORT_MAP[String(session.sport ?? '').toLowerCase()] ?? 'CYCLING',
        blockSummaries,
        history: [],
      };
      resolve({ summary, completedAt: fitCompletedAt(session) });
    });
  });
}
