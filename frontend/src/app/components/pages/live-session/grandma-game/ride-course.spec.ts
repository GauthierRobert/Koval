import { describe, expect, it } from 'vitest';
import { GameSession } from './engine/game-session';
import { RideCourse } from './ride-course';

function ride(session: GameSession, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.5)
    session.advance(0.5, { powerW: 250, targetW: 250, paused: false });
}

describe('RideCourse', () => {
  it('hands on a new stretch only once the rider is well into the one drawn', () => {
    const session = new GameSession({ node: 'P1', road: null }, 70, undefined, 5);
    const course = new RideCourse(() => ({ start: 'START' }));
    const first = course.start(session);
    expect(first.length).toBeGreaterThan(0);
    ride(session, 30);
    expect(course.next(session)).toBeNull();
    ride(session, 420);
    expect(session.race.riderDist - first.origin).toBeGreaterThan(2500);
    const next = course.next(session);
    expect(next).not.toBeNull();
    expect(next!.origin).toBeGreaterThan(first.origin);
    expect(course.next(session)).toBeNull();
  });

  it('hands on a new stretch when the rider picks another road', () => {
    const session = new GameSession({ node: 'P1', road: null }, 70, undefined, 5);
    const course = new RideCourse(() => ({ start: 'START' }));
    course.start(session);
    const junction = session.track.junction;
    const other = junction.options.findIndex((_, i) => i !== junction.chosen);
    if (other < 0) return;
    session.choose(other);
    expect(course.next(session)).not.toBeNull();
  });

  it('reports the gradient in half percents, on change only', () => {
    const session = new GameSession({ node: 'L1', road: null }, 70, undefined, 5);
    const course = new RideCourse(() => ({ start: 'START' }));
    const first = course.gradeChange(session);
    expect(first).not.toBeNull();
    expect((first! * 2) % 1).toBe(0);
    expect(course.gradeChange(session)).toBeNull();
    const seen = new Set<number>([first!]);
    for (let i = 0; i < 240; i++) {
      ride(session, 1);
      const grade = course.gradeChange(session);
      if (grade !== null) seen.add(grade);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
