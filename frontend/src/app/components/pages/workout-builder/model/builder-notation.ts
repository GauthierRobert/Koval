import { isSet, WorkoutBlock } from '../../../../models/training.model';
import { parseNotationToSets } from '../../../../services/workout-notation-parser';
import { DEFAULT_LABEL, isAutoLabel, makeRepeat, purposeOf } from './builder-blocks';

function amount(b: WorkoutBlock): string {
  if (b.distanceMeters && !b.durationSeconds) {
    return b.distanceMeters % 1000 === 0 ? `${b.distanceMeters / 1000}km` : `${b.distanceMeters}m`;
  }
  const s = b.durationSeconds ?? 0;
  if (s >= 3600 && s % 3600 === 0) return `${s / 3600}h`;
  return s % 60 === 0 && s > 0 ? `${s / 60}min` : `${s}s`;
}

function leafToNotation(b: WorkoutBlock): string {
  const cadence = b.cadenceTarget ? `@${b.cadenceTarget}` : '';
  switch (b.type) {
    case 'PAUSE':
      return `${amount(b)} P`;
    case 'FREE':
    case 'TRANSITION':
      return `${amount(b)} F`;
    case 'RAMP':
      return `${amount(b)} ${b.intensityStart ?? 50}>${b.intensityEnd ?? 50}%${cadence}`;
    case 'WARMUP':
      return `${amount(b)} W${b.intensityTarget ?? 50}%${cadence}`;
    case 'COOLDOWN':
      return `${amount(b)} C${b.intensityTarget ?? 50}%${cadence}`;
    default:
      return `${amount(b)} ${b.intensityTarget ?? 50}%${cadence}`;
  }
}

/** The blocks written as workout notation, e.g. `10min W60% - 5x(3min 115% - 3min 50%)`. */
export function blocksToNotation(blocks: WorkoutBlock[]): string {
  return blocks
    .map((b) =>
      isSet(b)
        ? `${b.repetitions ?? 1}x(${b.elements!.map(leafToNotation).join(' - ')})`
        : leafToNotation(b),
    )
    .join(' - ');
}

/** True when the blocks hold details notation cannot express (cues, swim details, rest rules…). */
export function hasDetailsNotationDrops(blocks: WorkoutBlock[]): boolean {
  return blocks.some(
    (b) =>
      !!b.description ||
      !!b.strokeType ||
      !!b.equipment?.length ||
      !!b.sendOffSeconds ||
      !!b.zoneTarget ||
      b.type === 'TRANSITION' ||
      (isSet(b) && ((b.restDurationSeconds ?? 0) > 0 || hasDetailsNotationDrops(b.elements!))) ||
      (!isAutoLabel(b.label) && !isSet(b)),
  );
}

/**
 * Parse notation into builder blocks. Parser labels ("Steady 85%") are replaced by purpose names,
 * and inside a repeat the easier steps become recovery rather than work.
 * Throws WorkoutNotationError on invalid input.
 */
export function notationToBlocks(notation: string): WorkoutBlock[] {
  return parseNotationToSets(notation).map((b) => {
    if (b.elements?.length) {
      const children = b.elements.map(normalizeLeaf);
      const hardest = Math.max(...children.map((c) => c.intensityTarget ?? 0));
      const steps = children.map((c) =>
        c.type === 'INTERVAL' &&
        (c.intensityTarget ?? 0) < hardest &&
        (c.intensityTarget ?? 0) <= 75
          ? { ...c, type: 'STEADY' as const, label: DEFAULT_LABEL.RECOVERY }
          : c,
      );
      return makeRepeat(b.repetitions ?? 1, steps);
    }
    return normalizeLeaf(b);
  });
}

function normalizeLeaf(b: ReturnType<typeof parseNotationToSets>[number]): WorkoutBlock {
  const { repetitions: _r, elements: _e, ...leaf } = b;
  const block: WorkoutBlock = { ...leaf };
  block.label = DEFAULT_LABEL[purposeOf({ ...block, label: '' })];
  return block;
}
