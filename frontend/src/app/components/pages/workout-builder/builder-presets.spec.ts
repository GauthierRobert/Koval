import { describe, expect, it } from 'vitest';
import {
  BUILDER_PRESETS,
  NOTATION_EXAMPLES,
  notationToBlocks,
  presetNotation,
} from './builder-presets';

describe('builder presets', () => {
  it('every preset and example parses for every sport', () => {
    for (const p of BUILDER_PRESETS) {
      for (const sport of ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'] as const) {
        expect(notationToBlocks(presetNotation(p, sport)).length).toBeGreaterThan(0);
      }
    }
    for (const e of NOTATION_EXAMPLES) expect(notationToBlocks(e.notation).length).toBe(3);
  });

  it('turns repeats into builder sets', () => {
    const [set] = notationToBlocks('4x(8min 100% - 4min P)');
    expect(set.repetitions).toBe(4);
    expect(set.label).toBe('4x Set');
    expect(set.elements).toHaveLength(2);
    expect(set.restDurationSeconds).toBe(0);
  });
});
