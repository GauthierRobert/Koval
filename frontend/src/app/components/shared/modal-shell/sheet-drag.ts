/** Downward distance (px) past which releasing a sheet closes it, whatever the speed. */
export const SHEET_DISMISS_DISTANCE = 120;
/** Share of the sheet height that also counts as "far enough" on short sheets. */
export const SHEET_DISMISS_RATIO = 0.3;
/** Release speed (px/ms) that closes the sheet after a short flick. */
export const SHEET_FLICK_VELOCITY = 0.5;
/** A flick must still travel this far, so a tap on the handle never closes. */
export const SHEET_FLICK_MIN_DISTANCE = 24;

/**
 * Offset to render while the finger is at `delta` px below where it started.
 * Downward follows the finger; upward resists (rubber band) so the sheet never detaches.
 */
export function sheetDragOffset(delta: number): number {
  if (delta >= 0) return delta;
  return -Math.sqrt(-delta) * 2;
}

/** Whether releasing after dragging `delta` px at `velocity` px/ms should close the sheet. */
export function shouldDismissSheet(delta: number, velocity: number, sheetHeight: number): boolean {
  if (delta <= 0) return false;
  const threshold = Math.min(SHEET_DISMISS_DISTANCE, sheetHeight * SHEET_DISMISS_RATIO);
  if (delta >= threshold) return true;
  return velocity >= SHEET_FLICK_VELOCITY && delta >= SHEET_FLICK_MIN_DISTANCE;
}

/** Tracks one drag gesture: offset and release velocity from the last few pointer samples. */
export class SheetDragTracker {
  private readonly samples: { y: number; t: number }[] = [];

  constructor(
    private readonly startY: number,
    startTime: number,
  ) {
    this.samples.push({ y: startY, t: startTime });
  }

  move(y: number, t: number): number {
    this.samples.push({ y, t });
    // Only the last ~100 ms matter for the release speed.
    while (this.samples.length > 2 && t - this.samples[0].t > 100) this.samples.shift();
    return y - this.startY;
  }

  /** Downward speed in px/ms over the recent samples (0 when held still). */
  velocity(): number {
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const dt = last.t - first.t;
    return dt > 0 ? (last.y - first.y) / dt : 0;
  }
}
