import type { GameSession } from './engine/game-session';
import type { Course } from './sketch/sketch-course';
import { buildCourse } from './sketch/sketch-route';

/** The drawn stretch of road is moved on once the rider is this far into it, metres. */
const COURSE_SLIDE_M = 2500;

/**
 * The stretch of road the picture holds: only the road around the rider is ever drawn, so
 * a new stretch is built as the ride goes on. Also tells the gradient under the wheels.
 */
export class RideCourse {
  private course: Course | null = null;
  /** The road's version the stretch was built from. */
  private version = -1;
  private rideId = '';
  private lastGrade = Number.NaN;

  /** `startLabel`: the lettering on the start arch, in the rider's language. */
  constructor(private readonly startLabel: () => string) {}

  /** The first stretch of a ride (also when its picture is built again). */
  start(session: GameSession): Course {
    this.rideId = `ride-${Date.now()}`;
    return this.build(session, null);
  }

  /**
   * A new stretch when the road ahead changed (a junction was decided or the rider picked
   * another road) or the rider is well into the stretch drawn; null while the picture's
   * stretch still holds.
   */
  next(session: GameSession): Course | null {
    const course = this.course;
    if (!course) return null;
    const moved = session.race.riderDist - course.origin > COURSE_SLIDE_M;
    if (session.track.version === this.version && !moved) return null;
    return this.build(session, course);
  }

  /**
   * The gradient under the rider in % when it changed, else null. Rounded to 0.5 %: the
   * trainer (SIM mode) is not flooded with commands.
   */
  gradeChange(session: GameSession): number | null {
    const grade = Math.round(session.track.gradientAt(session.race.riderDist) * 200) / 2;
    if (grade === this.lastGrade) return null;
    this.lastGrade = grade;
    return grade;
  }

  private build(session: GameSession, prev: Course | null): Course {
    const course = buildCourse(
      this.rideId,
      session.track,
      session.race.riderDist,
      { start: this.startLabel() },
      prev,
    );
    this.course = course;
    this.version = session.track.version;
    return course;
  }
}
