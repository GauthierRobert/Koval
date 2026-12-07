import { describe, expect, it } from 'vitest';
import { firstValueFrom } from 'rxjs';
import { BuilderStateService } from './builder-state.service';
import { ADD_KINDS } from './model/builder-presets';

const kind = (key: string) => ADD_KINDS.find((k) => k.key === key)!;

describe('BuilderStateService', () => {
  it('adds after the selection and selects the new block', () => {
    const s = new BuilderStateService();
    s.add(kind('WARMUP').make('CYCLING'));
    s.add(kind('COOLDOWN').make('CYCLING'));
    s.select({ index: 0, child: -1 });
    s.add(kind('INTERVALS').make('CYCLING'));
    expect(s.blocks.map((b) => b.label)).toEqual(['Warm-up', '4x Set', 'Cool-down']);
    expect(s.snapshot.selection).toEqual({ index: 1, child: 0 });
  });

  it('inserts blocks at a position without opening them, and clamps the index', () => {
    const s = new BuilderStateService();
    s.add(kind('WARMUP').make('CYCLING'));
    s.add(kind('COOLDOWN').make('CYCLING'));
    s.select(null);
    s.insertAt(1, kind('INTERVALS').make('CYCLING'));
    expect(s.blocks.map((b) => b.label)).toEqual(['Warm-up', '4x Set', 'Cool-down']);
    expect(s.snapshot.selection).toBeNull();
    s.insertAt(99, kind('STEADY').make('CYCLING'));
    expect(s.blocks).toHaveLength(4);
    s.undo();
    expect(s.blocks).toHaveLength(3);
  });

  it('keeps an open block open when blocks are inserted before it', () => {
    const s = new BuilderStateService();
    s.add(kind('WARMUP').make('CYCLING'));
    s.add(kind('COOLDOWN').make('CYCLING'));
    s.insertAt(0, kind('STEADY').make('CYCLING'));
    expect(s.snapshot.selection).toEqual({ index: 2, child: -1 });
    expect(s.blocks[2].label).toBe('Cool-down');
  });

  it('edits the selected block and undoes the edit', async () => {
    const s = new BuilderStateService();
    s.add(kind('STEADY').make('CYCLING'));
    s.updateSelected((b) => ({ ...b, intensityTarget: 90 }), 'pct');
    expect(s.blocks[0].intensityTarget).toBe(90);
    expect((await firstValueFrom(s.history$)).canUndo).toBe(true);
    s.undo();
    expect(s.blocks[0].intensityTarget).toBe(75);
    s.redo();
    expect(s.blocks[0].intensityTarget).toBe(90);
  });

  it('merges rapid edits of one field into one undo step', () => {
    const s = new BuilderStateService();
    s.add(kind('STEADY').make('CYCLING'));
    s.updateSelected((b) => ({ ...b, intensityTarget: 80 }), 'pct');
    s.updateSelected((b) => ({ ...b, intensityTarget: 85 }), 'pct');
    s.undo();
    expect(s.blocks[0].intensityTarget).toBe(75);
  });

  it('changes rounds, adds steps and ungroups a repeat', () => {
    const s = new BuilderStateService();
    s.add(kind('INTERVALS').make('CYCLING'));
    s.changeReps(0, 1);
    expect(s.blocks[0].repetitions).toBe(5);
    s.select(null);
    s.addStep(0);
    expect(s.blocks[0].elements).toHaveLength(3);
    expect(s.snapshot.selection).toBeNull();
    s.ungroup(0);
    expect(s.blocks).toHaveLength(15);
  });

  it('keeps the selection on its block when an earlier block is removed', () => {
    const s = new BuilderStateService();
    s.add(kind('WARMUP').make('CYCLING'));
    s.add(kind('STEADY').make('CYCLING'));
    s.remove({ index: 0, child: -1 });
    expect(s.snapshot.selection).toEqual({ index: 0, child: -1 });
    expect(s.blocks[0].label).toBe('Steady');
  });

  it('moves blocks and selects the moved one', () => {
    const s = new BuilderStateService();
    s.add(kind('WARMUP').make('CYCLING'));
    s.add(kind('COOLDOWN').make('CYCLING'));
    s.move(1, 0);
    expect(s.blocks.map((b) => b.label)).toEqual(['Cool-down', 'Warm-up']);
    expect(s.snapshot.selection).toEqual({ index: 0, child: -1 });
  });
});
