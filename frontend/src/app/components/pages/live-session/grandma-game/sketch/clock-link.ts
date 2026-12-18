/**
 * The page stamps each report of the ride with its frame clock and the engine carries the
 * riders on from that instant, on its own clock. In a worker the two clocks are meant to
 * read the same, but they need not: browsers round them differently, and a computer that
 * slept can leave them apart by seconds. A stamp from the future would hold the riders
 * still, one from the past would throw them ahead of where they are.
 *
 * So the engine measures the gap itself. A report cannot arrive before it was sent: the
 * smallest "arrival minus stamp" seen lately is the difference between the two clocks (plus
 * the fastest delivery, a fraction of a millisecond). Taking the smallest of many, not each
 * one, keeps a report that waited behind a frame from shaking the picture.
 */

/** The gap is the smallest seen over this many reports and the same number before them. */
const WINDOW = 40;

export class ClockLink {
  private windowMin = Infinity;
  private previousMin = Infinity;
  private seen = 0;

  /** `at`, stamped by the page, on the engine's clock. `now`: when it arrived, on that clock. */
  local(at: number, now: number): number {
    const lag = now - at;
    if (!Number.isFinite(lag)) return now;
    this.windowMin = Math.min(this.windowMin, lag);
    const gap = Math.min(this.windowMin, this.previousMin);
    if (++this.seen >= WINDOW) {
      this.previousMin = this.windowMin;
      this.windowMin = Infinity;
      this.seen = 0;
    }
    return at + gap;
  }
}
