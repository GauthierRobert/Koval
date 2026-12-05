import { describe, expect, it } from 'vitest';
import { WorkoutBlock } from '../../../../models/training.model';
import {
  blocksToNotation,
  hasDetailsNotationDrops,
  normalizeParsedBlocks,
} from './builder-notation';
import { purposeOf } from './builder-blocks';
import { TEMPLATES } from './builder-presets';

describe('builder notation', () => {
  it('writes a template as notation', () => {
    const blocks = TEMPLATES.find((t) => t.key === 'VO2')!.make('CYCLING');
    expect(blocksToNotation(blocks)).toBe('15min 50>75% - 5x(3min 115% - 3min 50%) - 10min 60>45%');
  });

  it('turns the easier steps of a parsed repeat into recovery and keeps its rest', () => {
    const [set] = normalizeParsedBlocks([
      {
        type: 'INTERVAL',
        label: '',
        repetitions: 4,
        restDurationSeconds: 120,
        restIntensity: 60,
        elements: [
          { type: 'INTERVAL', label: 'Interval 105%', durationSeconds: 240, intensityTarget: 105 },
          { type: 'INTERVAL', label: 'Interval 50%', durationSeconds: 180, intensityTarget: 50 },
        ],
      },
    ]);
    expect(set.repetitions).toBe(4);
    expect(set.restDurationSeconds).toBe(120);
    expect(set.restIntensity).toBe(60);
    expect(set.elements!.map(purposeOf)).toEqual(['WORK', 'RECOVERY']);
  });

  it('replaces parser labels with purpose names but keeps a label the user wrote', () => {
    const blocks = normalizeParsedBlocks([
      { type: 'WARMUP', label: 'Warm-Up 60%', durationSeconds: 600, intensityTarget: 60 },
      { type: 'STEADY', label: 'Steady 85%', durationSeconds: 1200, intensityTarget: 85 },
      { type: 'PAUSE', label: 'Recovery', durationSeconds: 120 },
      { type: 'STEADY', label: 'Seuil', durationSeconds: 600, intensityTarget: 95 },
    ]);
    expect(blocks.map((b) => b.label)).toEqual(['Warm-up', 'Steady', 'Rest', 'Seuil']);
  });

  it('writes odd durations in seconds and keeps cadence', () => {
    expect(
      blocksToNotation([
        {
          type: 'STEADY',
          label: 'Steady',
          durationSeconds: 90,
          intensityTarget: 80,
          cadenceTarget: 95,
        },
      ]),
    ).toBe('90s 80%@95');
  });

  it('writes zones, set rest, swim details, transitions, labels and notes', () => {
    const blocks: WorkoutBlock[] = [
      {
        type: 'WARMUP',
        label: 'Warm-up',
        durationSeconds: 600,
        zoneTarget: 'Z1',
        intensityTarget: 55,
      },
      {
        type: 'INTERVAL',
        label: '3x Set',
        repetitions: 3,
        restDurationSeconds: 180,
        restIntensity: 0,
        elements: [{ type: 'INTERVAL', label: 'Work', durationSeconds: 600, intensityTarget: 95 }],
      },
      {
        type: 'FREE',
        label: 'Free',
        distanceMeters: 50,
        strokeType: 'DRILL',
        equipment: ['FINS'],
        sendOffSeconds: 70,
      },
      { type: 'TRANSITION', label: 'Transition', durationSeconds: 120, transitionType: 'T2' },
      {
        type: 'STEADY',
        label: 'Seuil',
        durationSeconds: 1200,
        intensityTarget: 95,
        description: 'seated',
      },
    ];
    expect(blocksToNotation(blocks)).toBe(
      '10min WZ1 - 3x(10min 95%) r3min - 50m F DRILL +fins /1:10 - 2min T2 - 20min 95% "Seuil" {seated}',
    );
    expect(hasDetailsNotationDrops(blocks)).toBe(false);
  });

  it('flags only what the text cannot carry', () => {
    expect(
      hasDetailsNotationDrops([
        { type: 'STEADY', label: 'Steady', durationSeconds: 60, description: 'a } brace' },
      ]),
    ).toBe(true);
  });
});
