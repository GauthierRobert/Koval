import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { VolumeEntry } from '../../../../services/analytics.service';
import { PmcDataPoint } from '../../../../services/metrics.service';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric } from '../../../shared/volume-chart/volume-chart.utils';

import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';

/** Weekly volume by sport with the fitness trend on top. Not shown on phones. */
@Component({
  selector: 'app-dashboard-load-card',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    VolumeChartComponent,
    VolumeMetricToggleComponent,
  ],
  template: `
    <section class="lc glass" aria-labelledby="lc-title">
      <header class="ui-head lc-head">
        <h2 id="lc-title" class="section-label">{{ 'DASHBOARD.LOAD_TITLE' | translate }}</h2>
        @if (hasVolume) {
          <app-volume-metric-toggle [(metric)]="metric" />
        }
        <a class="ui-panel__link lc-link" routerLink="/pmc" fragment="volume"
          >{{ 'DASHBOARD.LOAD_SUBTITLE' | translate }} →</a
        >
      </header>
      @if (hasVolume) {
        <app-volume-chart class="lc-chart" [data]="volume" [metric]="metric" [fitness]="pmc" />
      } @else {
        <app-empty-state
          class="lc-empty"
          glyph="bar-chart"
          [bare]="true"
          [title]="'DASHBOARD.LOAD_EMPTY_TITLE' | translate"
          [caption]="'DASHBOARD.LOAD_EMPTY_HINT' | translate"
        />
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .lc {
      display: flex;
      flex-direction: column;
      gap: var(--space-md);
      height: 100%;
      box-sizing: border-box;
      padding: var(--space-lg);
      border-radius: var(--radius-xl);
    }
    .lc-head {
      margin: 0;
      align-items: center;
      justify-content: flex-start;
    }
    .lc-head h2 {
      margin: 0;
    }
    .lc-link {
      margin-left: auto;
    }
    .lc-chart {
      flex: 1;
      min-height: 260px;
    }
    .lc-empty {
      margin: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardLoadCardComponent {
  @Input() volume: VolumeEntry[] = [];
  @Input() pmc: PmcDataPoint[] = [];

  metric: VolumeMetric = 'time';

  get hasVolume(): boolean {
    return this.volume.some((week) => week.totalDurationSeconds > 0 || week.totalTss > 0);
  }
}
