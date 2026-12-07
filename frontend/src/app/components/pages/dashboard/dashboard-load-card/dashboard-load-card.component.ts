import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { VolumeEntry } from '../../../../services/analytics.service';
import { PmcDataPoint } from '../../../../services/metrics.service';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric } from '../../../shared/volume-chart/volume-chart.utils';

/** Weekly volume by sport with the fitness trend on top. */
@Component({
  selector: 'app-dashboard-load-card',
  standalone: true,
  imports: [RouterLink, TranslatePipe, VolumeChartComponent, VolumeMetricToggleComponent],
  template: `
    <section class="lc glass" aria-labelledby="lc-title">
      <header class="ui-head lc-head">
        <div class="ui-head__text">
          <h2 id="lc-title" class="section-label">{{ 'DASHBOARD.LOAD_TITLE' | translate }}</h2>
          <a class="lc-sub" routerLink="/pmc" fragment="volume">{{
            'DASHBOARD.LOAD_SUBTITLE' | translate
          }}</a>
        </div>
        <app-volume-metric-toggle [(metric)]="metric" />
      </header>
      <app-volume-chart class="lc-chart" [data]="volume" [metric]="metric" [fitness]="pmc" />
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
    }
    .lc-head h2 {
      margin: 0;
    }
    .lc-sub {
      font-size: var(--text-sm);
      color: var(--text-dim);
      text-decoration: none;
    }
    .lc-sub:hover {
      color: var(--text-color);
    }
    .lc-chart {
      flex: 1;
      min-height: 260px;
    }
    @media (max-width: 480px) {
      .lc {
        padding: var(--space-md);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardLoadCardComponent {
  @Input() volume: VolumeEntry[] = [];
  @Input() pmc: PmcDataPoint[] = [];

  metric: VolumeMetric = 'time';
}
