import { describe, expect, it } from 'vitest';
import { WorkoutBlock, flattenElements } from '../../../models/training.model';
import { blockColor } from '../../../services/zone-classification.service';
import {
  computeSetMarks,
  computeSetSpans,
  describeElement,
  formatShortDuration,
} from './set-brackets.util';

const leaf = (seconds: number, pct: number, extra: Partial<WorkoutBlock> = {}): WorkoutBlock => ({
  type: 'INTERVAL',
  label: '',
  durationSeconds: seconds,
  intensityTarget: pct,
  ...extra,
});

const WARMUP: WorkoutBlock = {
  type: 'RAMP',
  label: 'wu',
  durationSeconds: 600,
  intensityStart: 50,
  intensityEnd: 75,
};
const VO2: WorkoutBlock = {
  type: 'INTERVAL',
  label: '5x',
  repetitions: 5,
  elements: [leaf(180, 115), leaf(120, 50)],
};
const OVER_UNDER: WorkoutBlock = {
  type: 'INTERVAL',
  label: '2x',
  repetitions: 2,
  restDurationSeconds: 300,
  restIntensity: 55,
  elements: [
    { type: 'INTERVAL', label: '3x', repetitions: 3, elements: [leaf(120, 105), leaf(60, 92)] },
  ],
};

describe('set-brackets util', () => {
  it('describes leaves, nested sets and rest between reps', () => {
    expect(describeElement(VO2)).toBe('5 × (3′ 115%, 2′ 50%)');
    expect(describeElement(OVER_UNDER)).toBe('2 × (3 × (2′ 105%, 1′ 92%)) / 5′ rest');
    expect(describeElement(WARMUP)).toBe('10′ 50→75%');
  });

  it('describes distance, zone, free and pause blocks with translated words', () => {
    const swim: WorkoutBlock = {
      type: 'INTERVAL',
      label: '',
      repetitions: 8,
      elements: [
        { type: 'INTERVAL', label: '', distanceMeters: 100, zoneTarget: 'Z4' },
        { type: 'PAUSE', label: '', durationSeconds: 15 },
      ],
    };
    expect(describeElement(swim, { free: 'libre', rest: 'récup' })).toBe(
      '8 × (100m Z4, 15″ récup)',
    );
    expect(
      describeElement(
        { type: 'FREE', label: '', durationSeconds: 300 },
        { free: 'libre', rest: 'r' },
      ),
    ).toBe('5′ libre');
    expect(formatShortDuration(140)).toBe('2′20″');
  });

  it('returns one mark per flattened bar, aligned with flattenElements', () => {
    const blocks = [WARMUP, VO2, leaf(300, 60), OVER_UNDER];
    const marks = computeSetMarks(blocks);
    expect(marks).toHaveLength(flattenElements(blocks).length);
    expect(marks[0]).toBeNull();

    const vo2 = marks.slice(1, 11);
    expect(vo2.every((m) => m?.setIndex === 0 && m.row === 0)).toBe(true);
    expect(vo2[0]?.label).toBe('5 × (3′ 115%, 2′ 50%)');
    expect(vo2.slice(1).every((m) => m?.label === null)).toBe(true);
    expect(vo2.map((m) => [m?.first, m?.last])).toEqual([
      [true, false],
      ...Array(8).fill([false, false]),
      [false, true],
    ]);
    expect(marks[11]).toBeNull();

    // 2 reps × 6 bars + 1 inserted rest between reps
    const ou = marks.slice(12);
    expect(ou).toHaveLength(13);
    expect(ou.every((m) => m?.setIndex === 1 && m.row === 1)).toBe(true);
  });

  it('colours a set by its hardest block using the app palette', () => {
    const [mark] = computeSetMarks([VO2]);
    expect(mark?.color).toBe(blockColor(leaf(180, 115)));
  });

  it('lets a label run until the next bracket on its row', () => {
    // sets: VO2 (row 0, 600–2100s), OVER_UNDER (row 1), VO2 again (row 0, starts at 3480s: 600 + 1500 + 2×540 + 300)
    const blocks = [WARMUP, VO2, OVER_UNDER, VO2];
    const marks = computeSetMarks(blocks);
    const firsts = marks.filter((m) => m?.first);
    // First VO2 label may span 600s → 3480s; its first bar lasts 180s.
    expect(firsts[0]?.labelRoomPct).toBeCloseTo(((3480 - 600) / 180) * 100, 5);
    expect(marks.filter((m) => !m?.first).every((m) => m === null || m.labelRoomPct === null)).toBe(
      true,
    );
    const spans = computeSetSpans(blocks, (b) => b.durationSeconds ?? 0);
    expect(spans[0].labelRoomPct).toBeCloseTo(((3480 - 600) / 1500) * 100, 5);
    // The last set on a row may run to the end of the workout.
    expect(spans[2].labelRoomPct).toBeCloseTo(100, 5);
  });

  it('positions spans by duration', () => {
    const spans = computeSetSpans([WARMUP, VO2, leaf(300, 60)], (b) => b.durationSeconds ?? 0);
    expect(spans).toHaveLength(1);
    expect(spans[0].leftPct).toBeCloseTo((600 / 2400) * 100, 5);
    expect(spans[0].widthPct).toBeCloseTo((1500 / 2400) * 100, 5);
  });
});
