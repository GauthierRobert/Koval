import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from './engine/game-session';
import { RideJournal } from './ride-journal';
import type { RideNarration } from './ride-narration';
import type { RideOutcome } from './ride-progress';

describe('RideJournal', () => {
  beforeEach(() => localStorage.clear());

  function setup() {
    const narration = { announce: vi.fn() } as unknown as RideNarration;
    const published: RideOutcome[] = [];
    const journal = new RideJournal(narration, (outcome) => published.push(outcome));
    journal.progress.startRide('day');
    const session = new GameSession({ node: 'P1', road: null }, 70, undefined, 3);
    return { journal, session, published, narration };
  }

  it('hands the recap on every few seconds of riding, not on every step', () => {
    const { journal, session, published } = setup();
    for (let t = 0; t < 12; t += 0.05) {
      session.advance(0.05, { powerW: 200, targetW: 200, paused: false });
      journal.tick(0.05, session);
    }
    expect(published.length).toBe(2);
    expect(published[1].rideSeconds).toBeGreaterThan(published[0].rideSeconds);
    expect(published[1].level.level).toBeGreaterThanOrEqual(1);
  });

  it('saves the ride as a ghost now and then, in case the tab is closed', () => {
    const { journal, session } = setup();
    const finish = vi.spyOn(session, 'finish');
    for (let t = 0; t < 61; t += 0.5) journal.tick(0.5, session);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('announces what the ride won when it is recorded', () => {
    const { journal, session, narration, published } = setup();
    journal.record(session);
    expect(narration.announce).toHaveBeenCalledTimes(1);
    expect(published).toHaveLength(1);
  });
});
