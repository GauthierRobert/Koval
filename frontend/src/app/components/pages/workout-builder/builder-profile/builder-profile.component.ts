import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
  ViewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { BehaviorSubject, combineLatest, distinctUntilChanged, map } from 'rxjs';
import { BuilderDeckService } from '../builder-deck.service';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockPath } from '../model/builder-blocks';
import { formatClock } from '../model/builder-metrics';
import { SegmentView } from '../model/builder-view';
import { ZoneOption } from '../builder-units.service';

interface GridLine {
  bottom: number;
  label: string;
  threshold: boolean;
}

interface Tick {
  left: number;
  label: string;
  align: 'start' | 'center' | 'end';
}

const TICK_STEPS = [60, 120, 300, 600, 900, 1800, 3600];

/**
 * The workout's shape: one bar per played block, coloured by zone. Click a bar to edit it; drop a
 * shape from the deck on it to insert the shape there.
 */
@Component({
  selector: 'app-builder-profile',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './builder-profile.component.html',
  styleUrl: './builder-profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderProfileComponent implements AfterViewInit {
  private deck = inject(BuilderDeckService);
  private destroyRef = inject(DestroyRef);
  private segments$ = new BehaviorSubject<SegmentView[]>([]);

  @ViewChild('plot', { static: true }) private plot!: ElementRef<HTMLElement>;

  @Input({ required: true }) set segments(value: SegmentView[]) {
    this.segments$.next(value);
  }
  get segments(): SegmentView[] {
    return this.segments$.value;
  }
  @Input() anySelected = false;
  @Input() legend: ZoneOption[] = [];
  /** Headline figures (duration, load…), already formatted. Empty while there is no block. */
  @Input() stats: { key: string; value: string }[] = [];
  /** Name of the 100% line: "FTP" for power, a plain percentage for paces. */
  @Input() thresholdLabel = 'FTP';
  @Output() pick = new EventEmitter<BlockPath>();

  /** Where a dragged shape would land: the gap before the target block's first bar, in px. */
  readonly marker$ = combineLatest([
    this.deck.drag$.pipe(
      map((d) => d?.index ?? null),
      distinctUntilChanged(),
    ),
    this.segments$,
  ]).pipe(
    map(([index]) => (index == null ? null : { left: markerLeft(this.plot.nativeElement, index) })),
  );

  lines: GridLine[] = [];
  ticks: Tick[] = [];

  @Input({ required: true }) set scale(scale: number) {
    const pcts = [50, 75, 100, 125, 150, 200, 250].filter((p) => p < scale);
    this.lines = pcts.map((p) => ({
      bottom: (p / scale) * 100,
      label: `${p}%`,
      threshold: p === 100,
    }));
  }

  @Input({ required: true }) set seconds(total: number) {
    if (!total) {
      this.ticks = [];
      return;
    }
    // At most five labels, so they never run into each other on a phone.
    const step = TICK_STEPS.find((s) => total / s <= 5) ?? 7200;
    const ticks: Tick[] = [];
    for (let t = 0; t <= total; t += step) {
      const left = (t / total) * 100;
      // Leave room for the end label so the last two never overlap.
      if (t > 0 && left > 80) break;
      ticks.push({ left, label: formatClock(t), align: t === 0 ? 'start' : 'center' });
    }
    ticks.push({ left: 100, label: formatClock(total), align: 'end' });
    this.ticks = ticks;
  }

  ngAfterViewInit(): void {
    const el = this.plot.nativeElement;
    const unregister = this.deck.register({ el, indexAt: (x) => indexAtX(el, x) });
    this.destroyRef.onDestroy(unregister);
  }
}

/**
 * Left offset (px, from the plot's left edge) of the gap before the first bar of top-level block
 * `index`, or after the last bar when dropping at the end. Measured on the bars themselves: their
 * gaps and minimum width make positions drift from a pure share of the time.
 */
function markerLeft(plot: HTMLElement, index: number): number {
  const bars = Array.from(plot.querySelectorAll<HTMLElement>('.bar[data-index]'));
  if (!bars.length) return 0;
  const origin = plot.getBoundingClientRect().left;
  const first = bars.find((bar) => Number(bar.dataset['index']) >= index);
  if (first) return first.getBoundingClientRect().left - origin - 1;
  return bars[bars.length - 1].getBoundingClientRect().right - origin + 1;
}

/** Top-level index for a drop at viewport x: before or after the block under the pointer. */
function indexAtX(plot: HTMLElement, x: number): number {
  const spans = new Map<number, { left: number; right: number }>();
  plot.querySelectorAll<HTMLElement>('.bar[data-index]').forEach((bar) => {
    const i = Number(bar.dataset['index']);
    const r = bar.getBoundingClientRect();
    const span = spans.get(i);
    spans.set(i, span ? { left: span.left, right: r.right } : { left: r.left, right: r.right });
  });
  let last = -1;
  for (const [i, span] of spans) {
    if (x < (span.left + span.right) / 2) return i;
    last = i;
  }
  return last + 1;
}
