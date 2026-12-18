/** The overlay is refreshed five times a second: numbers do not read any faster. */
export const HUD_INTERVAL_S = 0.2;
/**
 * Ride steps per second. The picture carries the riders on between two reports at their
 * speed, so this only sets how soon a change of power shows (50 ms), not how smooth it is.
 */
export const RIDE_HZ = 20;
/** Steps per second while the game is hidden behind the data view: only the ride advances. */
export const HIDDEN_HZ = 10;

/**
 * Longest gap between two steps that still counts as riding time: the workout recorder
 * catches up the same three minutes. After a longer one (the computer slept) it records
 * nothing and pauses the ride, so the game rides nothing either.
 */
export const MAX_FRAME_GAP_S = 180;

/**
 * Steps the ride `rate()` times a second with the real time since the last step: a slow
 * machine must not ride slower, and neither must a tab the browser lets run once a second,
 * or once a minute, because the rider is watching a film in another one. The ride is worked
 * out in small physics steps whatever the gap (see `GameSession.advance`).
 *
 * It runs on a timer, not on screen refreshes: the picture is drawn on its own thread and
 * carries the riders on between two reports (see `SketchWorld`), so the page only has to
 * work out the ride a few times a second. Asking for an animation frame on every refresh
 * would wake the page's rendering 60 to 144 times a second for nothing. A timer also keeps
 * the ride (and grandma) going while the tab is in the background.
 */
export class RideLoop {
  private timer?: ReturnType<typeof setTimeout>;
  private last = 0;

  constructor(
    private readonly rate: () => number,
    private readonly onStep: (elapsedS: number) => void,
  ) {}

  start(): void {
    this.stop();
    this.last = performance.now();
    this.schedule();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /**
   * Steps now instead of at the next beat: the game is back on screen and must not show its
   * old picture until then. `zone` keeps the timer out of Angular's change detection.
   */
  now(zone: { runOutsideAngular(fn: () => void): void }): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    zone.runOutsideAngular(this.step);
  }

  private schedule(): void {
    this.timer = setTimeout(this.step, 1000 / Math.max(1, this.rate()));
  }

  private step = (): void => {
    const now = performance.now();
    const gap = Math.max(0, (now - this.last) / 1000);
    const elapsed = gap > MAX_FRAME_GAP_S ? 0 : gap;
    this.last = now;
    // Scheduled first: a step that throws must not stop the ride.
    this.schedule();
    this.onStep(elapsed);
  };
}

/** True once every `seconds` of the time fed to it. */
export function every(seconds: number): (elapsedS: number) => boolean {
  let since = 0;
  return (elapsedS) => {
    since += elapsedS;
    if (since < seconds) return false;
    since = 0;
    return true;
  };
}
