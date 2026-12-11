import { FramePacer } from './sketch/frame-pacer';

/** Longest gap between two frames that still counts as riding time. */
const MAX_FRAME_GAP_S = 1;

/**
 * Calls the ride back on screen refreshes, no more often than `maxFps()`, with the real time
 * since the last call: a slow machine must not ride slower. A long gap (tab in the
 * background, debugger) is capped so nobody teleports down the road.
 */
export class RideLoop {
  private id?: number;
  private last = 0;
  private readonly pacer = new FramePacer();

  constructor(
    private readonly maxFps: () => number,
    private readonly onFrame: (elapsedS: number) => void,
  ) {}

  start(): void {
    this.stop();
    this.last = performance.now();
    this.id = requestAnimationFrame(this.step);
  }

  stop(): void {
    if (this.id !== undefined) cancelAnimationFrame(this.id);
    this.id = undefined;
  }

  private step = (now: number): void => {
    this.id = requestAnimationFrame(this.step);
    if (!this.pacer.due(now, this.maxFps())) return;
    const elapsed = Math.min(MAX_FRAME_GAP_S, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.onFrame(elapsed);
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
