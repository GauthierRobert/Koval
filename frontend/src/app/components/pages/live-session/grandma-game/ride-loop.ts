/** Longest gap between two steps that still counts as riding time. */
const MAX_FRAME_GAP_S = 1;

/**
 * Steps the ride `rate()` times a second with the real time since the last step: a slow
 * machine must not ride slower. A long gap (debugger, a throttled background tab) is capped
 * so nobody teleports down the road.
 *
 * It runs on a timer, not on screen refreshes: the picture is drawn on its own thread and
 * carries the riders on between two reports (see `SketchWorld`), so the page only has to
 * work out the ride a few times a second. Asking for an animation frame on every refresh
 * would wake the page's rendering 60 to 144 times a second for nothing. A timer also keeps
 * the ride (and grandma) going, more slowly, while the tab is in the background.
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

  private schedule(): void {
    this.timer = setTimeout(this.step, 1000 / Math.max(1, this.rate()));
  }

  private step = (): void => {
    const now = performance.now();
    const elapsed = Math.min(MAX_FRAME_GAP_S, Math.max(0, (now - this.last) / 1000));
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
