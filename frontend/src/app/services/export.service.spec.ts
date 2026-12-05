import { describe, expect, it } from 'vitest';
import type { Training } from '../models/training.model';
import { buildZwiftWorkout } from './export.service';

function training(blocks: unknown[], extra: Partial<Training> = {}): Training {
  return { title: 'Sweet spot', sportType: 'CYCLING', blocks, ...extra } as unknown as Training;
}

describe('buildZwiftWorkout', () => {
  it('writes power as a fraction of FTP', () => {
    const xml = buildZwiftWorkout(
      training([{ type: 'INTERVAL', durationSeconds: 300, intensityTarget: 105, label: 'Hard' }]),
    );

    expect(xml).toContain('<SteadyState Duration="300" Power="1.05"');
    expect(xml).toContain('message="Hard"');
  });

  it('does not fail without description or labels', () => {
    const xml = buildZwiftWorkout(training([{ type: 'STEADY', durationSeconds: 60 }]));

    expect(xml).toContain('<description></description>');
    expect(xml).not.toContain('textevent');
  });

  it('escapes XML and skips zero-length blocks', () => {
    const xml = buildZwiftWorkout(
      training(
        [
          { type: 'RAMP', durationSeconds: 600, intensityStart: 50, intensityEnd: 90 },
          { type: 'INTERVAL', durationSeconds: 0, intensityTarget: 120 },
        ],
        { title: 'Over & under <3>' },
      ),
    );

    expect(xml).toContain('<name>Over &amp; under &lt;3&gt;</name>');
    expect(xml).toContain('<Ramp Duration="600" PowerLow="0.50" PowerHigh="0.90"');
    expect(xml).not.toContain('Power="1.20"');
  });

  it('expands repeat sets', () => {
    const xml = buildZwiftWorkout(
      training([
        {
          type: 'INTERVAL',
          repetitions: 3,
          elements: [{ type: 'INTERVAL', durationSeconds: 60, intensityTarget: 120 }],
        },
      ]),
    );

    expect(xml.match(/Power="1.20"/g)).toHaveLength(3);
  });
});
