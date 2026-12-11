import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { WorkoutBlock } from '../../../../models/training.model';
import { LiveMetrics } from '../../../../services/sensor-fusion.util';
import { buildRideChart, VIEW_H, VIEW_W } from './ride-chart.geometry';

let nextId = 0;

/**
 * Live ride chart: the instant power ridden so far, drawn over the workout profile when there is
 * one (zone-coloured blocks, ramps sloped), with a cursor at the current second and the watts of
 * the moment. Without targets it shows a rolling 20 min power window. The SVG stretches to its host; labels are HTML so text stays crisp.
 *
 * `history` is mutated in place by the recorder: the chart recomputes when `elapsed` changes.
 */
@Component({
  selector: 'app-ride-chart',
  standalone: true,
  templateUrl: './ride-chart.component.html',
  styleUrl: './ride-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.compact]': "variant() === 'compact'" },
})
export class RideChartComponent {
  readonly blocks = input<WorkoutBlock[]>([]);
  readonly history = input<LiveMetrics[]>([]);
  readonly elapsed = input(0);
  readonly currentBlockIndex = input(0);
  readonly blockElapsed = input(0);
  readonly ftp = input<number | null>(null);
  readonly intensityPercent = input(100);
  readonly variant = input<'full' | 'compact'>('full');
  readonly ariaLabel = input('');

  readonly viewBox = `0 0 ${VIEW_W} ${VIEW_H}`;
  readonly viewH = VIEW_H;
  readonly clipId = `ride-chart-ridden-${nextId++}`;
  readonly clipUrl = `url(#${this.clipId})`;

  readonly geometry = computed(() =>
    buildRideChart({
      blocks: this.blocks(),
      history: this.history(),
      elapsed: this.elapsed(),
      currentBlockIndex: this.currentBlockIndex(),
      blockElapsed: this.blockElapsed(),
      ftp: this.ftp(),
      intensityPercent: this.intensityPercent(),
    }),
  );
}
