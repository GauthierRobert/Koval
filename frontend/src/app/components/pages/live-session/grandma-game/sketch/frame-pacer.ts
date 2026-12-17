/**
 * Caps the game's frame rate. `requestAnimationFrame` fires at the screen's refresh rate, so
 * a 144 Hz laptop panel would draw 144 frames a second: more than twice the work, heat and
 * battery for a ride that looks the same at 60. The pacer lets one screen refresh in N
 * through (evenly spaced, no judder), N being chosen from the measured refresh interval.
 */

/** Refresh intervals are measured over this many callbacks. */
const WINDOW = 40;
/**
 * A frame is due this share of a refresh interval early: rounds N to the nearest whole
 * number, leaning towards the faster choice so a cap never lands under its target
 * (30 asked on a 75 Hz screen gives 37.5, not 25).
 */
const EARLY = 0.55;

export class FramePacer {
  private lastCallback = Number.NaN;
  private lastFrame = Number.NaN;
  /** Shortest interval between two callbacks in the current and previous windows. */
  private windowMin = Infinity;
  private previousMin = Infinity;
  private seen = 0;

  /** The shortest time between two screen refreshes seen lately, ms (Infinity: not known yet). */
  get refresh(): number {
    return Math.min(this.windowMin, this.previousMin);
  }

  /**
   * Call once per `requestAnimationFrame` callback with its timestamp (ms). True when a
   * frame should be simulated and drawn now, false to skip this screen refresh.
   */
  due(now: number, maxFps: number): boolean {
    this.measure(now);
    if (Number.isNaN(this.lastFrame)) {
      this.lastFrame = now;
      return true;
    }
    const refresh = this.refresh;
    const slack = Number.isFinite(refresh) ? refresh * EARLY : 0;
    if (now - this.lastFrame < 1000 / maxFps - slack) return false;
    this.lastFrame = now;
    return true;
  }

  private measure(now: number): void {
    const delta = now - this.lastCallback;
    this.lastCallback = now;
    // Gaps (tab in the background) and duplicates say nothing about the screen.
    if (!(delta > 2 && delta < 100)) return;
    this.windowMin = Math.min(this.windowMin, delta);
    if (++this.seen < WINDOW) return;
    this.previousMin = this.windowMin;
    this.windowMin = Infinity;
    this.seen = 0;
  }
}
