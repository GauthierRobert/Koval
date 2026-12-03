import { WorkoutBlock } from '../../../models/training.model';
import { parseNotationToSets } from '../../../services/workout-notation-parser';

type SportType = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';

/** A one-click building block, expressed in workout notation so users can learn the syntax. */
export interface BuilderPreset {
  key: string;
  /** i18n key under BUILDER.PRESET_* */
  labelKey: string;
  /** CSS colour token for the chip dot. */
  color: string;
  notation: string;
  swimNotation: string;
}

export const BUILDER_PRESETS: BuilderPreset[] = [
  {
    key: 'warmup',
    labelKey: 'BUILDER.PRESET_WARMUP',
    color: 'var(--info-color)',
    notation: '10min W60%',
    swimNotation: '400m W60%',
  },
  {
    key: 'endurance',
    labelKey: 'BUILDER.PRESET_ENDURANCE',
    color: 'var(--success-color)',
    notation: '30min 70%',
    swimNotation: '1000m 75%',
  },
  {
    key: 'tempo',
    labelKey: 'BUILDER.PRESET_TEMPO',
    color: 'var(--accent-color)',
    notation: '2x(15min 85% - 5min P)',
    swimNotation: '3x(300m 85% - 20s P)',
  },
  {
    key: 'threshold',
    labelKey: 'BUILDER.PRESET_THRESHOLD',
    color: 'var(--accent-color)',
    notation: '4x(8min 100% - 4min P)',
    swimNotation: '6x(100m 100% - 15s P)',
  },
  {
    key: 'vo2',
    labelKey: 'BUILDER.PRESET_VO2',
    color: 'var(--danger-color)',
    notation: '5x(3min 115% - 3min P)',
    swimNotation: '8x(50m 115% - 20s P)',
  },
  {
    key: 'sprints',
    labelKey: 'BUILDER.PRESET_SPRINTS',
    color: 'var(--danger-color)',
    notation: '6x(15s 170% - 3min P)',
    swimNotation: '8x(25m 130% - 30s P)',
  },
  {
    key: 'ramp',
    labelKey: 'BUILDER.PRESET_RAMP',
    color: 'var(--accent-color)',
    notation: '10min 60>100%',
    swimNotation: '400m 60>95%',
  },
  {
    key: 'cooldown',
    labelKey: 'BUILDER.PRESET_COOLDOWN',
    color: 'var(--info-color)',
    notation: '10min C50%',
    swimNotation: '200m C55%',
  },
];

/** Complete workouts users can load into the text box as a starting point. */
export const NOTATION_EXAMPLES: { labelKey: string; notation: string }[] = [
  {
    labelKey: 'BUILDER.EXAMPLE_SWEET_SPOT',
    notation: '15min W60% - 2x(20min 90% - 5min P) - 10min C50%',
  },
  { labelKey: 'BUILDER.EXAMPLE_VO2', notation: '15min W60% - 5x(3min 115% - 3min P) - 10min C50%' },
  { labelKey: 'BUILDER.EXAMPLE_ENDURANCE', notation: '10min W60% - 90min 70% - 10min C50%' },
];

export function presetNotation(preset: BuilderPreset, sport: SportType): string {
  return sport === 'SWIMMING' ? preset.swimNotation : preset.notation;
}

/**
 * Parse notation into builder blocks: repeats become editable sets labelled like the ones
 * created by hand ("5x Set"). Throws WorkoutNotationError on invalid input.
 */
export function notationToBlocks(notation: string): WorkoutBlock[] {
  return parseNotationToSets(notation).map(toBuilderBlock);
}

function toBuilderBlock(b: ReturnType<typeof parseNotationToSets>[number]): WorkoutBlock {
  if (b.elements?.length) {
    const reps = b.repetitions ?? 1;
    return {
      type: 'INTERVAL',
      label: `${reps}x Set`,
      repetitions: reps,
      elements: b.elements.map(toBuilderBlock),
      restDurationSeconds: 0,
      restIntensity: 0,
    };
  }
  const { repetitions: _r, elements: _e, ...leaf } = b;
  return { ...leaf };
}
