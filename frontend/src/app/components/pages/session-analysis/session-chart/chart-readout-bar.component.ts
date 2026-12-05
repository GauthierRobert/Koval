import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FitRecord } from '../../../../services/metrics.service';
import { formatElapsed, MetricKey, SessionSeries } from '../analysis/series';
import { computeRangeStats } from '../analysis/range-stats';
import { hoverItems, rangeItems, ReadoutItem } from './chart-readout';
import { IndexRange } from './session-chart.component';

/**
 * Readout above the timeline: the selection's averages whenever a selection exists (hovering never
 * replaces them), else the values under the cursor, else the whole session's, plus the zoom and
 * selection actions.
 */
@Component({
  selector: 'app-chart-readout-bar',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="readout" [attr.data-mode]="readoutMode()" aria-live="polite">
      <div class="readout-head">
        @switch (readoutMode()) {
          @case ('hover') {
            @let h = hoverLabel();
            <span class="readout-context num">{{ h?.time }}</span>
            @if (h?.km) {
              <span class="readout-meta num">{{ h?.km }} km</span>
            }
          }
          @case ('selection') {
            @let s = selectionStats()!;
            <span class="readout-context">{{ 'ANALYSIS.CHART.SELECTION' | translate }}</span>
            <span class="readout-meta num">
              {{ formatElapsed(s.startSec) }} – {{ formatElapsed(s.startSec + s.durationSec) }} ·
              {{ formatElapsed(s.durationSec) }}
              @if (s.distanceM > 0) {
                · {{ (s.distanceM / 1000).toFixed(2) }} km
              }
            </span>
          }
          @default {
            <span class="readout-context">{{ 'ANALYSIS.CHART.SESSION_AVERAGES' | translate }}</span>
          }
        }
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
      <dl class="readout-values">
        @for (item of readout(); track item.key) {
          <div class="readout-item" [attr.data-metric]="item.key">
            <dt><span class="swatch" aria-hidden="true"></span>{{ item.label | translate }}</dt>
            <dd>
              <span class="num">{{ item.value }}</span>
              <span class="unit">{{ item.unit }}</span>
              @if (item.sub) {
                <span class="sub">{{ item.sub }}</span>
              }
            </dd>
          </div>
        }
      </dl>
    </div>
  `,
  styleUrl: './chart-readout-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartReadoutBarComponent {
  readonly records = input.required<FitRecord[]>();
  readonly sport = input.required<string>();
  readonly series = input.required<SessionSeries>();
  readonly keys = input.required<MetricKey[]>();
  readonly smoothed = input.required<Partial<Record<MetricKey, Float32Array>>>();
  readonly hoverIdx = input<number | null>(null);
  readonly selection = input<IndexRange | null>(null);
  readonly zoomed = input(false);

  readonly zoomIn = output<void>();
  readonly clear = output<void>();
  readonly fullSession = output<void>();

  readonly formatElapsed = formatElapsed;

  private readonly sessionStats = computed(() =>
    computeRangeStats(this.records(), 0, this.records().length - 1, this.sport()),
  );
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
    const stats = this.sessionStats();
    return stats ? rangeItems(keys, stats, this.series(), this.sport()) : [];
  });

  readonly hoverLabel = computed(() => {
    const idx = this.hoverIdx();
    if (idx == null) return null;
    const s = this.series();
    return { time: formatElapsed(s.t[idx]), km: s.hasDistance ? s.d[idx].toFixed(2) : null };
  });
}
