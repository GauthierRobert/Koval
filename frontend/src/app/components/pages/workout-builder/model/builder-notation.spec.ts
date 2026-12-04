import { describe, expect, it } from 'vitest';
import { blocksToNotation, hasDetailsNotationDrops, notationToBlocks } from './builder-notation';
import { purposeOf } from './builder-blocks';
import { TEMPLATES } from './builder-presets';

describe('builder notation', () => {
  it('writes blocks as notation the parser reads back', () => {
    const blocks = TEMPLATES.find((t) => t.key === 'VO2')!.make('CYCLING');
    const text = blocksToNotation(blocks);
    expect(text).toBe('15min 50>75% - 5x(3min 115% - 3min 50%) - 10min 60>45%');
    expect(blocksToNotation(notationToBlocks(text))).toBe(text);
  });

  it('turns the easier steps of a repeat into recovery', () => {
    const [set] = notationToBlocks('4x(4min 105% - 3min 50%)');
    expect(set.repetitions).toBe(4);
    expect(set.elements!.map(purposeOf)).toEqual(['WORK', 'RECOVERY']);
  });

  it('replaces parser labels with purpose names', () => {
    const blocks = notationToBlocks('10min W60% - 20min 85% - 2min P - 400m 80%');
    expect(blocks.map((b) => b.label)).toEqual(['Warm-up', 'Steady', 'Rest', 'Steady']);
    expect(blocks[3]).toMatchObject({ distanceMeters: 400 });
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

  it('rejects text it cannot read', () => {
    expect(() => notationToBlocks('5x(3min')).toThrow();
  });

  it('flags details the text cannot carry', () => {
    expect(hasDetailsNotationDrops(notationToBlocks('10min 85%'))).toBe(false);
    expect(
      hasDetailsNotationDrops([
        { type: 'STEADY', label: 'Steady', durationSeconds: 60, description: 'seated' },
      ]),
    ).toBe(true);
  });
});
