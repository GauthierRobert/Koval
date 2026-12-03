import { describe, expect, it } from 'vitest';
import { BlockHistory } from './builder-history';
import { WorkoutBlock } from '../../../models/training.model';

const b = (label: string): WorkoutBlock[] => [{ type: 'STEADY', label }];

describe('BlockHistory', () => {
  it('undoes and redoes snapshots', () => {
    const h = new BlockHistory();
    h.record(b('a'));
    expect(h.undo(b('b'))).toEqual(b('a'));
    expect(h.canRedo).toBe(true);
    expect(h.redo(b('a'))).toEqual(b('b'));
  });

  it('coalesces rapid edits with the same key', () => {
    const h = new BlockHistory();
    h.record(b('a'), 'field');
    h.record(b('ab'), 'field');
    expect(h.undo(b('abc'))).toEqual(b('a'));
    expect(h.canUndo).toBe(false);
  });

  it('clears redo after a new change', () => {
    const h = new BlockHistory();
    h.record(b('a'));
    h.undo(b('b'));
    h.record(b('a'));
    expect(h.canRedo).toBe(false);
  });
});
