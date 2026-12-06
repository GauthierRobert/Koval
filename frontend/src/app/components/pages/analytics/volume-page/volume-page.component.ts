import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AnalyticsService } from '../../../../services/analytics.service';
import { VolumeChartComponent } from '../../../shared/volume-chart/volume-chart.component';
import { VolumeMetricToggleComponent } from '../../../shared/volume-chart/volume-metric-toggle.component';
import { VolumeMetric } from '../../../shared/volume-chart/volume-chart.utils';
import { toDateKey } from '../../../../utils/date.utils';
import { formatPeriodLabel } from './period-label';
import { IntensityDistributionComponent } from './intensity-distribution/intensity-distribution.component';

@Component({
  selector: 'app-volume-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    VolumeChartComponent,
    VolumeMetricToggleComponent,
    IntensityDistributionComponent,
  ],
  templateUrl: './volume-page.component.html',
  styleUrl: './volume-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VolumePageComponent implements OnInit {
  private analyticsService = inject(AnalyticsService);
  private translate = inject(TranslateService);

  volume$ = this.analyticsService.volume$;
  loading$ = this.analyticsService.loading$;

  dateFrom = '';
  dateTo = '';
  volumeGroupBy: 'week' | 'month' = 'week';
  volumeMetric: VolumeMetric = 'time';
  readonly skeletonRows = [0, 1, 2, 3, 4, 5];

  ngOnInit(): void {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 90);
    this.dateTo = toDateKey(to);
    this.dateFrom = toDateKey(from);
    this.loadData();
  }

  loadData(): void {
    this.analyticsService.loadVolume(this.dateFrom, this.dateTo, this.volumeGroupBy);
  }

  periodLabel(period: string): string {
    return formatPeriodLabel(period, this.translate.getCurrentLang() || 'en');
  }

  formatDuration(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  formatDistance(meters: number): string {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.round(meters)} m`;
  }
}
