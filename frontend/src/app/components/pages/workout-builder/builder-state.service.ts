import { Injectable } from '@angular/core';
import { BehaviorSubject, distinctUntilChanged, map } from 'rxjs';
import { isSet, TrainingType, WorkoutBlock } from '../../../models/training.model';
import { BlockHistory } from './builder-history';
import {
  appendStep,
  blockAt,
  BlockPath,
  DEFAULT_LABEL,
  duplicateAt,
  insertAfter,
  removeAt,
  repeatAt,
  samePath,
  ungroupAt,
  updateAt,
  withReps,
} from './model/builder-blocks';
import { BuilderSport } from './model/builder-presets';

export interface BuilderMeta {
  title: string;
  description: string;
  sportType: BuilderSport;
  trainingType: TrainingType;
}

export interface BuilderSelection {
  path: BlockPath;
  block: WorkoutBlock;
  /** The repeat holding the block, when it is a step. */
  parent: WorkoutBlock | null;
}

interface BuilderState {
  meta: BuilderMeta;
  blocks: WorkoutBlock[];
  selection: BlockPath | null;
}

/**
 * State of one workout-builder page: metadata, the block tree and the selected block. Every change
 * to the blocks goes through {@link commit}, so it can be undone. Provided by the page component.
 */
@Injectable()
export class BuilderStateService {
  private readonly history = new BlockHistory();
  private readonly state = new BehaviorSubject<BuilderState>({
    meta: { title: '', description: '', sportType: 'CYCLING', trainingType: 'MIXED' },
    blocks: [],
    selection: null,
  });
  private readonly historyTick = new BehaviorSubject(0);

  readonly meta$ = this.state.pipe(
    map((s) => s.meta),
    distinctUntilChanged(),
  );
  readonly blocks$ = this.state.pipe(
    map((s) => s.blocks),
    distinctUntilChanged(),
  );
  readonly selectionPath$ = this.state.pipe(
    map((s) => s.selection),
    distinctUntilChanged((a, b) => a === b || samePath(a, b)),
  );
  readonly selection$ = this.state.pipe(
    map((s) => this.resolve(s)),
    distinctUntilChanged(
      (a, b) =>
        a?.block === b?.block &&
        a?.parent === b?.parent &&
        samePath(a?.path ?? null, b?.path ?? null),
    ),
  );
  readonly history$ = this.historyTick.pipe(
    map(() => ({ canUndo: this.history.canUndo, canRedo: this.history.canRedo })),
  );

  get snapshot(): BuilderState {
    return this.state.value;
  }

  get blocks(): WorkoutBlock[] {
    return this.state.value.blocks;
  }

  get meta(): BuilderMeta {
    return this.state.value.meta;
  }

  /** Load a stored workout: no undo entry, nothing selected. */
  load(meta: BuilderMeta, blocks: WorkoutBlock[]): void {
    this.state.next({ meta, blocks, selection: null });
  }

  updateMeta(patch: Partial<BuilderMeta>): void {
    const s = this.state.value;
    this.state.next({ ...s, meta: { ...s.meta, ...patch } });
  }

  select(path: BlockPath | null): void {
    const s = this.state.value;
    this.state.next({ ...s, selection: path && blockAt(s.blocks, path) ? path : null });
  }

  // ── Block edits ────────────────────────────────────────────────

  /** Insert blocks after the selection (or at the end) and select the first new leaf. */
  add(added: WorkoutBlock[]): void {
    if (!added.length) return;
    const { blocks, index } = insertAfter(this.blocks, this.currentTop(), added);
    this.commit(blocks, { index, child: isSet(added[0]) ? 0 : -1 });
  }

  /**
   * Insert blocks at a top-level position (a shape from the deck). Nothing opens: an open block
   * stays open, moved along if the new blocks land before it.
   */
  insertAt(index: number, added: WorkoutBlock[]): void {
    if (!added.length) return;
    const at = Math.max(0, Math.min(index, this.blocks.length));
    const blocks = [...this.blocks];
    blocks.splice(at, 0, ...added);
    const sel = this.state.value.selection;
    const kept = sel && sel.index >= at ? { ...sel, index: sel.index + added.length } : sel;
    this.commit(blocks, kept);
  }

  /** Replace the whole workout (template or typed notation). */
  replace(blocks: WorkoutBlock[], coalesceKey?: string): void {
    this.commit(blocks, null, coalesceKey);
  }

  remove(path: BlockPath): void {
    const sel = this.state.value.selection;
    const keep =
      sel && !samePath(sel, path) && sel.index !== path.index ? this.shifted(sel, path) : null;
    this.commit(removeAt(this.blocks, path), keep);
  }

  duplicate(path: BlockPath): void {
    const r = duplicateAt(this.blocks, path);
    this.commit(r.blocks, r.path);
  }

  repeat(index: number): void {
    this.commit(repeatAt(this.blocks, index), { index, child: -1 });
  }

  changeReps(index: number, delta: number): void {
    const set = this.blocks[index];
    if (!set) return;
    this.commit(
      updateAt(this.blocks, { index, child: -1 }, (b) => withReps(b, (b.repetitions ?? 1) + delta)),
      this.state.value.selection,
      `reps:${index}`,
    );
  }

  ungroup(index: number): void {
    this.commit(ungroupAt(this.blocks, index), null);
  }

  /** Append a recovery step to a repeat (closed). */
  addStep(index: number): void {
    const step: WorkoutBlock = {
      type: 'STEADY',
      label: DEFAULT_LABEL.RECOVERY,
      durationSeconds: 120,
      intensityTarget: 50,
    };
    // Added at the end of the repeat and left closed: whatever was open stays open.
    const r = appendStep(this.blocks, index, step);
    this.commit(r.blocks, this.state.value.selection);
  }

  /** Edit the selected block in place. Rapid edits of the same field merge into one undo step. */
  updateSelected(fn: (b: WorkoutBlock) => WorkoutBlock, field: string): void {
    const sel = this.state.value.selection;
    if (!sel) return;
    this.commit(updateAt(this.blocks, sel, fn), sel, `${sel.index}:${sel.child}:${field}`);
  }

  /** Reorder top-level blocks. */
  move(from: number, to: number): void {
    if (from === to) return;
    const blocks = [...this.blocks];
    const [moved] = blocks.splice(from, 1);
    blocks.splice(to, 0, moved);
    this.commit(blocks, { index: to, child: -1 });
  }

  undo(): void {
    const previous = this.history.undo(this.blocks);
    if (previous) this.restore(previous);
  }

  redo(): void {
    const next = this.history.redo(this.blocks);
    if (next) this.restore(next);
  }

  // ── Internals ──────────────────────────────────────────────────

  private commit(blocks: WorkoutBlock[], selection: BlockPath | null, coalesceKey?: string): void {
    this.history.record(this.blocks, coalesceKey);
    const s = this.state.value;
    this.state.next({
      ...s,
      blocks,
      selection: selection && blockAt(blocks, selection) ? selection : null,
    });
    this.historyTick.next(this.historyTick.value + 1);
  }

  private restore(blocks: WorkoutBlock[]): void {
    this.state.next({ ...this.state.value, blocks, selection: null });
    this.historyTick.next(this.historyTick.value + 1);
  }

  private currentTop(): BlockPath | null {
    const sel = this.state.value.selection;
    return sel ? { index: sel.index, child: -1 } : null;
  }

  /** Keep a selection valid after removing another top-level block. */
  private shifted(sel: BlockPath, removed: BlockPath): BlockPath {
    if (removed.child >= 0 || sel.index < removed.index) return sel;
    return { ...sel, index: sel.index - 1 };
  }

  private resolve(s: BuilderState): BuilderSelection | null {
    if (!s.selection) return null;
    const block = blockAt(s.blocks, s.selection);
    if (!block) return null;
    const parent = s.selection.child >= 0 ? s.blocks[s.selection.index] : null;
    return { path: s.selection, block, parent };
  }
}
