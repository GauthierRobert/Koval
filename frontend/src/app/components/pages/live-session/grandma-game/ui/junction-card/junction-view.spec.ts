import { describe, expect, it } from 'vitest';
import { GameSession } from '../../engine/game-session';
import { LOCK_M } from '../../engine/world-route';
import { junctionView } from './junction-view';

describe('junctionView', () => {
  it('stays hidden while the junction is far, then lists its roads', () => {
    const session = new GameSession({ node: 'T3', road: 'T3-T5' }, 75, undefined, 1);
    // The Ghisallo is a long road: its junction is more than 4 km from the choice.
    expect(junctionView(session)).toBeNull();
    const short = new GameSession({ node: 'A7', road: 'A7-A8' }, 75, undefined, 1);
    const view = junctionView(short)!;
    expect(view.place).toBe('Koppenberg');
    expect(view.distance).toBeCloseTo(short.track.junction.at, 0);
    expect(view.toDecide).toBeCloseTo(short.track.junction.at - LOCK_M, 0);
    expect(view.options.map((o) => o.name).sort()).toEqual([
      'Kapelmuur',
      'Oudenaarde',
      'Taaienberg',
      'Tulpenhoek',
    ]);
  });

  it('tells which road ends with a famous climb, only the way it is climbed', () => {
    const up = junctionView(new GameSession({ node: 'A7', road: 'A7-A8' }, 75, undefined, 1))!;
    expect(up.options.find((o) => o.name === 'Kapelmuur')?.climb).toBe('kapelmuur');
    expect(up.options.find((o) => o.name === 'Tulpenhoek')?.climb).toBeUndefined();
    // Coming the other way, the Koppenberg and the Paterberg are descents.
    const down = junctionView(new GameSession({ node: 'A9', road: 'A8-A9' }, 75, undefined, 1))!;
    expect(down.place).toBe('Koppenberg');
    expect(down.options.find((o) => o.name === 'Paterberg')?.climb).toBeUndefined();
    expect(down.options.find((o) => o.name === 'Tulpenhoek')?.climb).toBeUndefined();
    // The Taaienberg starts here: that one is a climb from this side.
    expect(down.options.find((o) => o.name === 'Taaienberg')?.climb).toBe('taaienberg');
  });
});
