import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { VolumeMetric } from './volume-chart.utils';

/** Time / TSS / Distance switcher paired with `app-volume-chart` (global `.ui-seg` control). */
@Component({
  selector: 'app-volume-metric-toggle',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ui-seg" role="group" [attr.aria-label]="'VOLUME_CHART.METRIC_ARIA' | translate">
      @for (o of options; track o.value) {
        <button
          type="button"
          class="ui-seg__btn"
          [attr.aria-pressed]="metric === o.value"
          (click)="metricChange.emit(o.value)"
        >
          {{ o.labelKey | translate }}
        </button>
      }
    </div>
  `,
})
export class VolumeMetricToggleComponent {
  @Input() metric: VolumeMetric = 'time';
  @Output() metricChange = new EventEmitter<VolumeMetric>();

  readonly options: { value: VolumeMetric; labelKey: string }[] = [
    { value: 'time', labelKey: 'VOLUME_CHART.METRIC_TIME' },
    { value: 'tss', labelKey: 'VOLUME_CHART.METRIC_TSS' },
    { value: 'distance', labelKey: 'VOLUME_CHART.METRIC_DISTANCE' },
  ];
}
