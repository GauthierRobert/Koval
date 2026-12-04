import { isSet, WorkoutBlock } from '../../../../models/training.model';

/** Where a block sits: a top-level index, plus a child index when it is a step inside a repeat. */
export interface BlockPath {
  index: number;
  /** -1 for a top-level block (or the repeat itself). */
  child: number;
}

/** What a block is for. Maps onto the stored block type; see {@link purposeOf}. */
export type Purpose =
  'WARMUP' | 'STEADY' | 'WORK' | 'RECOVERY' | 'COOLDOWN' | 'FREE' | 'REST' | 'TRANSITION';

export const PURPOSES: Purpose[] = [
  'WARMUP',
  'STEADY',
  'WORK',
  'RECOVERY',
  'COOLDOWN',
  'FREE',
  'REST',
  'TRANSITION',
];

/** Stored label for a block whose name the user has not changed. */
export const DEFAULT_LABEL: Record<Purpose, string> = {
  WARMUP: 'Warm-up',
  STEADY: 'Steady',
  WORK: 'Work',
  RECOVERY: 'Recovery',
  COOLDOWN: 'Cool-down',
  FREE: 'Free',
  REST: 'Rest',
  TRANSITION: 'Transition',
};

const CONSTANT_TYPE: Record<Purpose, WorkoutBlock['type']> = {
  WARMUP: 'WARMUP',
  STEADY: 'STEADY',
  WORK: 'INTERVAL',
  RECOVERY: 'STEADY',
  COOLDOWN: 'COOLDOWN',
  FREE: 'FREE',
  REST: 'PAUSE',
  TRANSITION: 'TRANSITION',
};

/** Labels the parser, the old builder or this builder generate: they follow the block's content. */
const AUTO_LABEL =
  /^(warm-?up|cool-?down|steady|interval|work|recovery|free|rest|transition|ramp|pause)\b.*$/i;

export function isAutoLabel(label: string | undefined): boolean {
  return !label || AUTO_LABEL.test(label.trim());
}

/**
 * The block's purpose. Constant blocks read it from their type; a ramp is always stored as RAMP
 * (the backend normalises any start/end block to it), so its purpose comes from its label.
 */
export function purposeOf(block: WorkoutBlock): Purpose {
  switch (block.type) {
    case 'WARMUP':
      return 'WARMUP';
    case 'COOLDOWN':
      return 'COOLDOWN';
    case 'INTERVAL':
      return 'WORK';
    case 'PAUSE':
      return 'REST';
    case 'FREE':
      return 'FREE';
    case 'TRANSITION':
      return 'TRANSITION';
  }
  const label = (block.label ?? '').trim().toLowerCase();
  if (/^recovery|^récup/.test(label)) return 'RECOVERY';
  if (/^warm/.test(label)) return 'WARMUP';
  if (/^cool/.test(label)) return 'COOLDOWN';
  if (/^(work|interval)/.test(label)) return 'WORK';
  return 'STEADY';
}

/** Purposes that carry an intensity target. */
export function hasIntensity(purpose: Purpose): boolean {
  return purpose !== 'FREE' && purpose !== 'REST' && purpose !== 'TRANSITION';
}

export function isRamp(block: WorkoutBlock): boolean {
  return block.type === 'RAMP';
}

/** The intensity a constant block holds, or where a ramp ends. */
export function targetPct(block: WorkoutBlock): number | null {
  if (isRamp(block)) return block.intensityEnd ?? null;
  return block.intensityTarget ?? null;
}

const clampPct = (v: number) => Math.max(20, Math.min(300, Math.round(v)));

/** Change what the block is for, keeping its amount and (when it still applies) its intensity. */
export function withPurpose(block: WorkoutBlock, purpose: Purpose): WorkoutBlock {
  const label = isAutoLabel(block.label) ? DEFAULT_LABEL[purpose] : block.label;
  if (!hasIntensity(purpose)) {
    return {
      ...block,
      type: CONSTANT_TYPE[purpose],
      label,
      intensityTarget: undefined,
      intensityStart: undefined,
      intensityEnd: undefined,
      zoneTarget: undefined,
      zoneLabel: undefined,
    };
  }
  if (isRamp(block)) return { ...block, label };
  const fallback = purpose === 'WORK' ? 100 : purpose === 'RECOVERY' ? 50 : 65;
  return {
    ...block,
    type: CONSTANT_TYPE[purpose],
    label,
    intensityTarget: block.intensityTarget ?? fallback,
  };
}

/** Constant ↔ ramp. A ramp keeps its purpose in its label. */
export function withShape(block: WorkoutBlock, ramp: boolean): WorkoutBlock {
  const purpose = purposeOf(block);
  const label = isAutoLabel(block.label) ? DEFAULT_LABEL[purpose] : block.label;
  if (ramp === isRamp(block)) return block;
  if (ramp) {
    const from = block.intensityTarget ?? 60;
    const to = purpose === 'COOLDOWN' ? from - 20 : from + 20;
    return {
      ...block,
      type: 'RAMP',
      label,
      intensityStart: clampPct(from),
      intensityEnd: clampPct(to),
      intensityTarget: undefined,
    };
  }
  const end = block.intensityEnd ?? block.intensityStart ?? 60;
  return {
    ...block,
    type: CONSTANT_TYPE[purpose],
    label,
    intensityTarget: end,
    intensityStart: undefined,
    intensityEnd: undefined,
  };
}

/** Set one intensity field, dropping zone text that would no longer match. */
export function withIntensity(
  block: WorkoutBlock,
  field: 'intensityTarget' | 'intensityStart' | 'intensityEnd',
  value: number,
): WorkoutBlock {
  return { ...block, [field]: clampPct(value), zoneTarget: undefined, zoneLabel: undefined };
}

/** Time and distance are exclusive: setting one clears the other. */
export function withAmount(block: WorkoutBlock, amount: { seconds?: number; meters?: number }) {
  if (amount.meters != null) {
    return {
      ...block,
      distanceMeters: Math.max(1, Math.round(amount.meters)),
      durationSeconds: undefined,
    };
  }
  const seconds = Math.max(5, Math.min(6 * 3600, Math.round(amount.seconds ?? 0)));
  return { ...block, durationSeconds: seconds, distanceMeters: undefined };
}

// ── Tree operations (all return a new list) ───────────────────────────

export function blockAt(blocks: WorkoutBlock[], path: BlockPath | null): WorkoutBlock | null {
  if (!path) return null;
  const top = blocks[path.index];
  if (!top) return null;
  if (path.child < 0) return top;
  return top.elements?.[path.child] ?? null;
}

export function updateAt(
  blocks: WorkoutBlock[],
  path: BlockPath,
  fn: (b: WorkoutBlock) => WorkoutBlock,
): WorkoutBlock[] {
  return blocks.map((top, i) => {
    if (i !== path.index) return top;
    if (path.child < 0) return fn(top);
    const elements = (top.elements ?? []).map((c, j) => (j === path.child ? fn(c) : c));
    return { ...top, elements };
  });
}

/** Remove a block; a repeat left without steps goes too. */
export function removeAt(blocks: WorkoutBlock[], path: BlockPath): WorkoutBlock[] {
  if (path.child < 0) return blocks.filter((_, i) => i !== path.index);
  const top = blocks[path.index];
  const elements = (top.elements ?? []).filter((_, j) => j !== path.child);
  if (elements.length === 0) return blocks.filter((_, i) => i !== path.index);
  return blocks.map((b, i) => (i === path.index ? { ...top, elements } : b));
}

/** Copy a block right after itself. Returns the list and the copy's path. */
export function duplicateAt(blocks: WorkoutBlock[], path: BlockPath) {
  const copy = structuredClone(blockAt(blocks, path)!);
  if (path.child < 0) {
    const next = [...blocks];
    next.splice(path.index + 1, 0, copy);
    return { blocks: next, path: { index: path.index + 1, child: -1 } };
  }
  const top = blocks[path.index];
  const elements = [...(top.elements ?? [])];
  elements.splice(path.child + 1, 0, copy);
  return {
    blocks: blocks.map((b, i) => (i === path.index ? { ...top, elements } : b)),
    path: { index: path.index, child: path.child + 1 },
  };
}

export function makeRepeat(reps: number, elements: WorkoutBlock[]): WorkoutBlock {
  return {
    type: 'INTERVAL',
    label: `${reps}x Set`,
    repetitions: reps,
    elements,
    restDurationSeconds: 0,
    restIntensity: 0,
  };
}

/** Wrap a top-level block into a repeat of two rounds. */
export function repeatAt(blocks: WorkoutBlock[], index: number): WorkoutBlock[] {
  return blocks.map((b, i) => (i === index && !isSet(b) ? makeRepeat(2, [b]) : b));
}

export function withReps(set: WorkoutBlock, reps: number): WorkoutBlock {
  const n = Math.max(1, Math.min(50, Math.round(reps)));
  const autoLabel = !set.label || /^\d+x( Set)?$/.test(set.label);
  return { ...set, repetitions: n, label: autoLabel ? `${n}x Set` : set.label };
}

/** Replace a repeat by every round it stands for, rest between rounds included. */
export function ungroupAt(blocks: WorkoutBlock[], index: number): WorkoutBlock[] {
  const set = blocks[index];
  if (!isSet(set)) return blocks;
  const reps = set.repetitions ?? 1;
  const rest = set.restDurationSeconds ?? 0;
  const out: WorkoutBlock[] = [];
  for (let r = 0; r < reps; r++) {
    set.elements!.forEach((c) => out.push(structuredClone(c)));
    if (rest > 0 && r < reps - 1) out.push(restBlock(rest, set.restIntensity ?? 0));
  }
  const next = [...blocks];
  next.splice(index, 1, ...out);
  return next;
}

function restBlock(seconds: number, intensity: number): WorkoutBlock {
  return intensity > 0
    ? {
        type: 'STEADY',
        label: DEFAULT_LABEL.RECOVERY,
        durationSeconds: seconds,
        intensityTarget: intensity,
      }
    : { type: 'PAUSE', label: DEFAULT_LABEL.REST, durationSeconds: seconds };
}

/** Insert new blocks after the selected top-level block (or at the end). */
export function insertAfter(blocks: WorkoutBlock[], path: BlockPath | null, added: WorkoutBlock[]) {
  const at = path ? path.index + 1 : blocks.length;
  const next = [...blocks];
  next.splice(at, 0, ...added);
  return { blocks: next, index: at };
}

export function appendStep(blocks: WorkoutBlock[], index: number, step: WorkoutBlock) {
  const top = blocks[index];
  const elements = [...(top.elements ?? []), step];
  return {
    blocks: blocks.map((b, i) => (i === index ? { ...top, elements } : b)),
    path: { index, child: elements.length - 1 },
  };
}

export function samePath(a: BlockPath | null, b: BlockPath | null): boolean {
  return !!a && !!b && a.index === b.index && a.child === b.child;
}
