import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionAnalysisStore } from '../session-analysis.store';
import { MmpPoint } from '../analysis/power';
import { IndexRange } from '../session-chart/session-chart.component';
import { PowerCurveComponent } from './power-curve.component';
import { WPrimeChartComponent } from './wprime-chart.component';
import { QuadrantChartComponent } from './quadrant-chart.component';

/** Power deep-dive for rides: best-power curve, W′ balance and pedalling quadrants. */
@Component({
  selector: 'app-power-tab',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    PowerCurveComponent,
    WPrimeChartComponent,
    QuadrantChartComponent,
  ],
  template: `
    @let curve = (store.powerCurve$ | async) ?? [];
    <div class="charts">
      @if (curve.length) {
        <app-power-curve [points]="curve" [ftp]="ftp()" (picked)="onPicked($event)" />
      }
      @if (store.wPrimeBalance$ | async; as wp) {
        <app-wprime-chart [data]="wp" />
      }
      @if (store.quadrants$ | async; as q) {
        <app-quadrant-chart [data]="q" />
      } @else if (!ftp()) {
        <p class="glass note">{{ 'ANALYSIS.POWER.NEEDS_FTP' | translate }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      container: power / inline-size;
    }
    .charts {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-md);
    }
    @container power (min-width: 640px) {
      .charts {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      /* The last card of an odd number takes the whole row. */
      .charts > :last-child:nth-child(odd) {
        grid-column: 1 / -1;
      }
    }
    .note {
      margin: 0;
      padding: var(--card-padding);
      border-radius: var(--card-radius);
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerTabComponent {
  readonly store = inject(SessionAnalysisStore);
  readonly ftp = input<number | null>(null);
  readonly pinned = output<{ key: string; range: IndexRange }>();

  onPicked(p: MmpPoint): void {
    this.pinned.emit({ key: `mmp-${p.sec}`, range: { startIdx: p.startIdx, endIdx: p.endIdx } });
  }
}
