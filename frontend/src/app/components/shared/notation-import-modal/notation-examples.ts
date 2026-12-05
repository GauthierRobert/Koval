import { NotationImportMode } from '../../../models/notation.model';

/** Starter texts shown by "Insert an example": one per import mode. */
export const NOTATION_EXAMPLES: Record<NotationImportMode, string> = {
  batch: [
    '# SPORT | Title | TYPE | notation',
    'RUN | Threshold 3x10 | THRESHOLD | 15min W - 3x(10min 95%) r2min - 10min C',
    'BIKE | Sweet spot 2x20 | SWEET_SPOT | 10min W - 2x(20min 90%) r5min - 10min C',
    'BIKE | Endurance | ENDURANCE | 90min Z2',
    'SWIM | Technique | 400m W FR - 8x(50m DRILL +fins /1:10) - 4x(100m FR 90%) r20s - 200m C',
    'BRICK | Bike + run | 60min Z2 - 2min T2 - 20min Z3',
  ].join('\n'),
  plan: [
    'PLAN 4-week FTP block | BIKE | start 2027-01-04',
    'DESC Three build weeks, then a recovery week',
    '',
    '@ss = Sweet spot | SWEET_SPOT | 10min W - 2x(20min 90%) r5min - 10min C',
    '@vo2 = VO2 5x3 | VO2MAX | 15min W - 5x(3min 115%) r3min - 10min C',
    '@z2 = Endurance | ENDURANCE | 90min Z2',
    '',
    'W1 Base | tss 350',
    '  TUE @ss',
    '  THU @vo2',
    '  SAT @z2 ; RUN | Brick run | 20min Z2',
    'W2-W3 = W1',
    'W4 Recovery',
    '  TUE 60min Z2',
    '  SAT @z2',
  ].join('\n'),
};

/** Copy-paste prompts with the syntax rules, for any AI assistant (served from public/prompts). */
export const NOTATION_PROMPT_URLS: Record<NotationImportMode, string> = {
  batch: '/prompts/koval-workouts-prompt.md',
  plan: '/prompts/koval-plan-prompt.md',
};
