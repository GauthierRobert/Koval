import { isSet, StrokeType, SwimEquipment, WorkoutBlock } from '../../../../models/training.model';
import { DEFAULT_LABEL, isAutoLabel, makeRepeat, purposeOf } from './builder-blocks';

const STROKE: Record<StrokeType, string> = {
  FREESTYLE: 'FR',
  BACKSTROKE: 'BK',
  BREASTSTROKE: 'BR',
  BUTTERFLY: 'FLY',
  IM: 'IM',
  KICK: 'KICK',
  PULL: 'PULL',
  DRILL: 'DRILL',
  CHOICE: 'CHOICE',
};

const EQUIPMENT: Record<SwimEquipment, string> = {
  PADDLES: 'paddles',
  PULL_BUOY: 'buoy',
  FINS: 'fins',
  SNORKEL: 'snorkel',
  BAND: 'band',
  KICKBOARD: 'kickboard',
};

function seconds(s: number): string {
  if (s >= 3600 && s % 3600 === 0) return `${s / 3600}h`;
  return s % 60 === 0 && s > 0 ? `${s / 60}min` : `${s}s`;
}

function amount(b: WorkoutBlock): string {
  if (b.distanceMeters && !b.durationSeconds) {
    return b.distanceMeters % 1000 === 0 ? `${b.distanceMeters / 1000}km` : `${b.distanceMeters}m`;
  }
  return seconds(b.durationSeconds ?? 0);
}

function clock(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The block's target: its zone when it has one, else its %. */
function target(b: WorkoutBlock, fallback: number): string {
  return b.zoneTarget ? b.zoneTarget : `${b.intensityTarget ?? fallback}%`;
}

/** Swim details, label and note: the parts written after the target. */
function extras(b: WorkoutBlock): string {
  const parts: string[] = [];
  if (b.strokeType) parts.push(STROKE[b.strokeType]);
  for (const e of b.equipment ?? []) parts.push(`+${EQUIPMENT[e]}`);
  if (b.sendOffSeconds) parts.push(`/${clock(b.sendOffSeconds)}`);
  if (!isAutoLabel(b.label) && !b.label.includes('"')) parts.push(`"${b.label}"`);
  if (b.description && !b.description.includes('}')) parts.push(`{${b.description}}`);
  return parts.length ? ' ' + parts.join(' ') : '';
}

function leafToNotation(b: WorkoutBlock): string {
  const cadence = b.cadenceTarget ? `@${b.cadenceTarget}` : '';
  const head = ((): string => {
    switch (b.type) {
      case 'PAUSE':
        return `${amount(b)} P`;
      case 'FREE':
        return `${amount(b)} F`;
      case 'TRANSITION':
        return `${amount(b)} ${b.transitionType ?? 'T2'}`;
      case 'RAMP':
        return `${amount(b)} ${b.intensityStart ?? 50}>${b.intensityEnd ?? 50}%${cadence}`;
      case 'WARMUP':
        return `${amount(b)} W${target(b, 50)}${cadence}`;
      case 'COOLDOWN':
        return `${amount(b)} C${target(b, 50)}${cadence}`;
      default:
        return `${amount(b)} ${target(b, 50)}${cadence}`;
    }
  })();
  return head + extras(b);
}

function rest(set: WorkoutBlock): string {
  const s = set.restDurationSeconds ?? 0;
  if (s <= 0) return '';
  const intensity = set.restIntensity ?? 0;
  return ` r${seconds(s)}${intensity > 0 ? ` ${intensity}%` : ''}`;
}

/** The blocks written as workout notation, e.g. `10min W60% - 5x(3min 115% - 3min 50%) r2min`. */
export function blocksToNotation(blocks: WorkoutBlock[]): string {
  return blocks
    .map((b) =>
      isSet(b)
        ? `${b.repetitions ?? 1}x(${b.elements!.map(leafToNotation).join(' - ')})${rest(b)}`
        : leafToNotation(b),
    )
    .join(' - ');
}

/** True when the blocks hold something the notation cannot carry (quotes in a label, braces in a note…). */
export function hasDetailsNotationDrops(blocks: WorkoutBlock[]): boolean {
  return blocks.some(
    (b) =>
      (!isAutoLabel(b.label) && !isSet(b) && b.label.includes('"')) ||
      !!b.description?.includes('}') ||
      (isSet(b) && hasDetailsNotationDrops(b.elements!)),
  );
}

/**
 * Turns blocks read by the backend parser into builder blocks. Parser labels ("Steady 85%") are
 * replaced by purpose names (a label the user wrote in quotes is kept), and inside a repeat the
 * easier steps become recovery rather than work.
 */
export function normalizeParsedBlocks(parsed: WorkoutBlock[]): WorkoutBlock[] {
  return parsed.map((b) => {
    if (b.elements?.length) {
      const children = b.elements.map(normalizeLeaf);
      const hardest = Math.max(...children.map((c) => c.intensityTarget ?? 0));
      const steps = children.map((c) =>
        c.type === 'INTERVAL' &&
        isAutoLabel(c.label) &&
        (c.intensityTarget ?? 0) < hardest &&
        (c.intensityTarget ?? 0) <= 75
          ? { ...c, type: 'STEADY' as const, label: DEFAULT_LABEL.RECOVERY }
          : c,
      );
      return {
        ...makeRepeat(b.repetitions ?? 1, steps),
        restDurationSeconds: b.restDurationSeconds ?? 0,
        restIntensity: b.restIntensity ?? 0,
      };
    }
    return normalizeLeaf(b);
  });
}

function normalizeLeaf(b: WorkoutBlock): WorkoutBlock {
  const { repetitions: _r, elements: _e, ...leaf } = b;
  const block: WorkoutBlock = { ...leaf };
  if (isAutoLabel(b.label)) block.label = DEFAULT_LABEL[purposeOf({ ...block, label: '' })];
  return block;
}
