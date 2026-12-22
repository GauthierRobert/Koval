import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * The keyboard and screen reader way into a chart that is otherwise read by pointing at it. Put it
 * inside the (positioned) plot: it lies over it, lets the pointer through, and is one Tab stop.
 *
 * To a screen reader it is a slider over the chart's points: it says the chart's name and a
 * one-sentence summary, then the values of each point the arrows reach. Left and right go one
 * point, Page up and Page down a tenth of the chart, Home and End to its ends, Escape lets go.
 */
@Component({
  selector: 'app-chart-reader',
  standalone: true,
  template: '',
  styles: `
    :host {
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      border-radius: var(--radius-sm);
    }

    :host:focus-visible {
      outline: 2px solid var(--focus-ring-color);
      outline-offset: -2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'slider',
    '[attr.tabindex]': 'count() ? 0 : null',
    'aria-valuemin': '1',
    '[attr.aria-valuemax]': 'count() || 1',
    '[attr.aria-valuenow]': '(index() ?? 0) + 1',
    '[attr.aria-valuetext]': 'spoken()',
    '[attr.aria-label]': 'label()',
    '(keydown)': 'onKey($event)',
  },
})
export class ChartReaderComponent {
  /** What the chart shows, e.g. "Best power by duration". */
  readonly label = input.required<string>();
  /** The chart in one sentence: said on arrival, before a point is read. */
  readonly summary = input('');
  /** How many points the arrows walk through. */
  readonly count = input.required<number>();
  /** The point being read; null when none is. */
  readonly index = input<number | null>(null);
  /** The values of that point, as on screen. */
  readonly reading = input<string | null>(null);
  /** Where the first arrow press goes: the first point, or today on a chart of days. */
  readonly start = input(0);

  readonly indexChange = output<number | null>();

  protected readonly spoken = computed(
    () => (this.index() === null ? null : this.reading()) || this.summary() || null,
  );

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const current = this.index();
    if (event.key === 'Escape') {
      if (current !== null) this.indexChange.emit(null);
      return;
    }
    const next = readerIndex(event.key, current, this.count(), this.start());
    if (next === null) return;
    event.preventDefault();
    if (next !== current) this.indexChange.emit(next);
  }
}

/** The point a key goes to, or null for a key that does nothing here. */
export function readerIndex(
  key: string,
  current: number | null,
  count: number,
  start = 0,
): number | null {
  if (count < 1) return null;
  const page = Math.max(2, Math.round(count / 10));
  const steps: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    PageUp: page,
    PageDown: -page,
    Home: -count,
    End: count,
  };
  if (!Object.hasOwn(steps, key)) return null;
  const isArrow = key.startsWith('Arrow');
  const target = current === null && isArrow ? start : (current ?? start) + steps[key];
  return Math.max(0, Math.min(count - 1, target));
}
