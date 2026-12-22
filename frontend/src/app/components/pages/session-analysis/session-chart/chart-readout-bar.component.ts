import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FitRecord } from '../../../../services/metrics.service';
import { formatElapsed, MetricKey, SessionSeries } from '../analysis/series';
import { computeRangeStats } from '../analysis/range-stats';
import { hoverItems, metricUnit, rangeItems, ReadoutItem } from './chart-readout';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { IndexRange } from './session-chart.component';
import { formatFixed } from '../../../shared/format/format.utils';

/** One metric switch of the readout, with the value it shows when its lane is on. */
interface ReadoutChip {
  key: MetricKey;
  label: string;
  icon: UiIconName;
  /** Icon drawn solid: the lane is on and the glyph still reads once filled. */
  filled: boolean;
  /** Unit of the value; a lane that is off shows its metric's name instead. */
  unit: string;
  on: boolean;
  item: ReadoutItem | null;
  /** Secondary figure; in hover mode the session's, kept invisible so the chip keeps its width. */
  sub: string | null;
  ghostSub: boolean;
}

/**
 * Readout above the timeline: one switch per metric, each showing its lane's value: the
 * selection's averages whenever a selection exists (hovering never replaces them), else the
 * value under the cursor, else the whole session's. Plus the zoom and selection actions.
 */
@Component({
  selector: 'app-chart-readout-bar',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent],
  template: `
    <div class="readout" [attr.data-mode]="readoutMode()">
      <!-- The timeline says each moment itself when its arrows are used. -->
      <div class="readout-context" [attr.aria-live]="readoutMode() === 'hover' ? 'off' : 'polite'">
        @switch (readoutMode()) {
          @case ('hover') {
            @let h = hoverLabel();
            <span class="ctx-title num">{{ h?.time }}</span>
            @if (h?.km) {
              <span class="ctx-meta num">{{ h?.km }} km</span>
            }
          }
          @case ('selection') {
            @let s = selectionStats()!;
            <span class="ctx-title">{{ 'ANALYSIS.CHART.SELECTION' | translate }}</span>
            <span class="ctx-meta num">
              {{ formatElapsed(s.startSec) }}–{{ formatElapsed(s.startSec + s.durationSec) }} ·
              {{ formatElapsed(s.durationSec) }}
              @if (s.distanceM > 0) {
                · {{ s.distanceM / 1000 | number: '1.2-2' }} km
              }
            </span>
          }
          @default {
            <span class="ctx-title">{{ 'ANALYSIS.CHART.SESSION_AVERAGES' | translate }}</span>
          }
        }
      </div>

      <div
        class="readout-chips"
        role="group"
        [attr.aria-label]="'ANALYSIS.CHART.METRICS' | translate"
      >
        @for (c of chips(); track c.key) {
          <button
            type="button"
            class="metric-chip"
            [attr.data-metric]="c.key"
            [attr.aria-pressed]="c.on"
            [attr.aria-label]="
              (c.label | translate) + (c.item ? ' ' + c.item.value + ' ' + c.unit : '')
            "
            [title]="c.label | translate"
            (click)="metricToggle.emit(c.key)"
          >
            <svg
              class="metric-icon"
              [appIcon]="c.icon"
              [filled]="c.filled"
              width="16"
              height="16"
              aria-hidden="true"
            ></svg>
            @if (c.item; as it) {
              <span class="chip-value num">{{ it.value }}</span>
              <span class="unit">{{ c.unit }}</span>
            } @else {
              <span class="unit">{{ c.label | translate }}</span>
            }
            @if (c.sub) {
              <span class="sub num" [class.is-ghost]="c.ghostSub" [attr.aria-hidden]="c.ghostSub">{{
                c.sub
              }}</span>
            }
          </button>
        }
      </div>

      <span class="readout-actions">
        @if (selection()) {
          <button type="button" class="chip-btn" (click)="zoomIn.emit()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6" />
              <path d="M20 20l-4.5-4.5M11 8v6M8 11h6" />
            </svg>
            {{ 'ANALYSIS.CHART.ZOOM_IN' | translate }}
          </button>
          <button
            type="button"
            class="chip-btn icon-only"
            (click)="clear.emit()"
            [attr.aria-label]="'ANALYSIS.CHART.CLEAR_SELECTION' | translate"
            [title]="'ANALYSIS.CHART.CLEAR_SELECTION' | translate"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        }
        @if (zoomed()) {
          <button type="button" class="chip-btn" (click)="fullSession.emit()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
            {{ 'ANALYSIS.CHART.FULL_SESSION' | translate }}
          </button>
        }
      </span>
    </div>
  `,
  styleUrl: './chart-readout-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartReadoutBarComponent {
  readonly records = input.required<FitRecord[]>();
  readonly sport = input.required<string>();
  readonly series = input.required<SessionSeries>();
  /** Every recorded metric, one switch each. */
  readonly metrics = input.required<{ key: MetricKey; label: string }[]>();
  /** The metrics whose lanes are shown. */
  readonly keys = input.required<MetricKey[]>();
  readonly smoothed = input.required<Partial<Record<MetricKey, Float32Array>>>();
  readonly hoverIdx = input<number | null>(null);
  readonly selection = input<IndexRange | null>(null);
  readonly zoomed = input(false);

  readonly zoomIn = output<void>();
  readonly clear = output<void>();
  readonly fullSession = output<void>();
  readonly metricToggle = output<MetricKey>();

  readonly formatElapsed = formatElapsed;

  private readonly sessionStats = computed(() =>
    computeRangeStats(this.records(), 0, this.records().length - 1, this.sport()),
  );
  private readonly sessionItems = computed(() => {
    const stats = this.sessionStats();
    return stats ? rangeItems(this.keys(), stats, this.series(), this.sport()) : [];
  });
  readonly selectionStats = computed(() => {
    const s = this.selection();
    return s ? computeRangeStats(this.records(), s.startIdx, s.endIdx, this.sport()) : null;
  });

  readonly readoutMode = computed<'hover' | 'selection' | 'session'>(() =>
    this.selectionStats() ? 'selection' : this.hoverIdx() != null ? 'hover' : 'session',
  );

  readonly readout = computed<ReadoutItem[]>(() => {
    const keys = this.keys();
    const selection = this.selectionStats();
    if (selection) return rangeItems(keys, selection, this.series(), this.sport());
    const idx = this.hoverIdx();
    if (idx != null) {
      const sm = this.smoothed();
      const values: Partial<Record<MetricKey, number>> = {};
      for (const k of keys) values[k] = sm[k]?.[idx] ?? NaN;
      return hoverItems(keys, values, this.series(), this.sport());
    }
    return this.sessionItems();
  });

  readonly chips = computed<ReadoutChip[]>(() => {
    const on = new Set(this.keys());
    const items = new Map(this.readout().map((i) => [i.key, i]));
    const hover = this.readoutMode() === 'hover';
    const sessionSubs = new Map(this.sessionItems().map((i) => [i.key, i.sub]));
    return this.metrics().map(({ key, label }) => {
      const icon = metricIcon(key, label);
      const item = on.has(key) ? (items.get(key) ?? null) : null;
      const sub = (hover ? sessionSubs.get(key) : item?.sub) ?? null;
      return {
        key,
        label,
        icon,
        filled: on.has(key) && icon !== 'gauge',
        unit: item?.unit ?? metricUnit(key, this.series(), this.sport()),
        on: on.has(key),
        item,
        sub: item ? sub : null,
        ghostSub: hover,
      };
    });
  });

  readonly hoverLabel = computed(() => {
    const idx = this.hoverIdx();
    if (idx == null) return null;
    const s = this.series();
    return { time: formatElapsed(s.t[idx]), km: s.hasDistance ? formatFixed(s.d[idx], 2) : null };
  });
}

const ICONS: Record<MetricKey, UiIconName> = {
  power: 'bolt',
  hr: 'heart',
  speed: 'gauge',
  cadence: 'metronome',
  elevation: 'mountain',
};

/** The switch's glyph; pace (a speed lane shown as /km or /100m) gets the stopwatch. */
function metricIcon(key: MetricKey, label: string): UiIconName {
  return label === 'ANALYSIS.METRIC_PACE' ? 'timer' : ICONS[key];
}
