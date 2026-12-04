import { TransitionType, WorkoutBlock } from '../../../models/training.model';
import { LegSport } from './workout-sheet.model';

export interface BrickSegment {
  /** Sport of the leg, or null for a transition segment. */
  sport: LegSport | null;
  transition: TransitionType | null;
  blocks: WorkoutBlock[];
}

/**
 * Splits a brick workout's top-level blocks into legs and transitions, and infers each leg's sport
 * from triathlon order: before T1 = swim, between T1 and T2 = bike, after T2 = run.
 * Transitions without a type read as T2 when alone (bike → run, the usual brick), else T1 then T2.
 * Bricks carry no sport per block, so this inference is the only source of a leg's units.
 */
export function splitBrickLegs(blocks: WorkoutBlock[]): BrickSegment[] {
  const transitionCount = blocks.filter((b) => b.type === 'TRANSITION').length;
  const segments: BrickSegment[] = [];
  let current: WorkoutBlock[] = [];
  let lastTransition: TransitionType | null = null;
  let seen = 0;

  const closeLeg = (next: TransitionType | null) => {
    if (current.length === 0) return;
    segments.push({
      sport: legSportBetween(lastTransition, next),
      transition: null,
      blocks: current,
    });
    current = [];
  };

  for (const block of blocks) {
    if (block.type !== 'TRANSITION') {
      current.push(block);
      continue;
    }
    const type = block.transitionType ?? defaultTransition(seen, transitionCount);
    seen++;
    closeLeg(type);
    segments.push({ sport: null, transition: type, blocks: [block] });
    lastTransition = type;
  }
  closeLeg(null);
  return segments;
}

/**
 * Sport of the leg holding the top-level block at `index`. A negative index means a block about to
 * be appended, which joins the last leg. Null for a transition or when nothing can be inferred.
 */
export function legSportAt(blocks: WorkoutBlock[], index: number): LegSport | null {
  const segments = splitBrickLegs(blocks);
  if (index < 0) {
    const tail = segments[segments.length - 1];
    if (!tail) return null;
    return tail.transition ? legSportBetween(tail.transition, null) : tail.sport;
  }
  let i = 0;
  for (const seg of segments) {
    for (let k = 0; k < seg.blocks.length; k++, i++) {
      if (i === index) return seg.sport;
    }
  }
  return null;
}

function defaultTransition(index: number, count: number): TransitionType {
  if (count === 1) return 'T2';
  return index === 0 ? 'T1' : 'T2';
}

function legSportBetween(before: TransitionType | null, after: TransitionType | null): LegSport {
  if (after === 'T1') return 'SWIMMING';
  if (after === 'T2') return 'CYCLING';
  if (before === 'T1') return 'CYCLING';
  if (before === 'T2') return 'RUNNING';
  return 'CYCLING';
}
