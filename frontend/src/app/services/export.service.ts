import { Injectable } from '@angular/core';
import { flattenElements, Training, WorkoutBlock } from '../models/training.model';

/**
 * Builds a Zwift workout file (.zwo). Power is a fraction of FTP, so the file works for any rider:
 * Zwift applies the FTP of the account that rides it.
 */
export function buildZwiftWorkout(training: Training): string {
  const blocks = flattenElements(training.blocks || [])
    .map(blockToZwiftXml)
    .filter((xml) => xml !== '')
    .join('\n        ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
    <author>Koval</author>
    <name>${escapeXml(training.title)}</name>
    <description>${escapeXml(training.description)}</description>
    <sportType>bike</sportType>
    <tags></tags>
    <workout>
        ${blocks}
    </workout>
</workout_file>`;
}

function blockToZwiftXml(block: WorkoutBlock): string {
  const duration = block.durationSeconds || 0;
  if (duration === 0) return ''; // Zwift rejects zero-length segments.
  const text = textEvent(block.label, duration);

  switch (block.type) {
    case 'PAUSE':
      return `<SteadyState Duration="${duration}" Power="0" pace="0">${text}</SteadyState>`;
    case 'WARMUP':
      return `<Warmup Duration="${duration}" PowerLow="0.50" PowerHigh="${ratio(block.intensityTarget, 50)}" pace="0">${text}</Warmup>`;
    case 'COOLDOWN':
      return `<Cooldown Duration="${duration}" PowerLow="${ratio(block.intensityTarget, 50)}" PowerHigh="0.50" pace="0">${text}</Cooldown>`;
    case 'RAMP':
      return `<Ramp Duration="${duration}" PowerLow="${ratio(block.intensityStart, 50)}" PowerHigh="${ratio(block.intensityEnd, 100)}" pace="0">${text}</Ramp>`;
    case 'FREE':
    case 'TRANSITION':
      return `<FreeRide Duration="${duration}" FlatRoad="1">${text}</FreeRide>`;
    case 'STEADY':
    case 'INTERVAL':
    default: {
      const cadence = block.cadenceTarget ? ` Cadence="${block.cadenceTarget}"` : '';
      return `<SteadyState Duration="${duration}" Power="${ratio(block.intensityTarget, 75)}" pace="0"${cadence}>${text}</SteadyState>`;
    }
  }
}

/** Percent of FTP → Zwift's FTP fraction. */
function ratio(percent: number | undefined | null, fallback: number): string {
  return ((percent || fallback) / 100).toFixed(2);
}

/** On-screen message shown a few seconds into the segment (never past its end). */
function textEvent(label: string | undefined | null, duration: number): string {
  if (!label) return '';
  const offset = Math.min(5, Math.max(0, duration - 1));
  return `\n            <textevent timeoffset="${offset}" message="${escapeXml(label)}"/>\n        `;
}

function escapeXml(value: string | undefined | null): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

@Injectable({
  providedIn: 'root',
})
export class ExportService {
  /** Downloads a cycling workout as a .zwo file for Zwift's Custom Workouts. */
  exportToZwift(training: Training): void {
    if (training.sportType !== 'CYCLING') return;
    this.downloadFile(
      buildZwiftWorkout(training),
      `${this.sanitizeFilename(training.title)}.zwo`,
      'application/xml',
    );
  }

  exportToJSON(training: Training): void {
    const json = JSON.stringify(training, null, 2);
    this.downloadFile(json, `${this.sanitizeFilename(training.title)}.json`, 'application/json');
  }

  private sanitizeFilename(filename: string): string {
    return (filename || 'workout').replace(/[^a-z0-9]/gi, '_').toLowerCase();
  }

  private downloadFile(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }
}
