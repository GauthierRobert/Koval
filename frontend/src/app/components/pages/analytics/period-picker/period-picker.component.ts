import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { PERIOD_LABEL_KEYS, PeriodDays } from './period';

/**
 * The one period control of the analytics pages: rolling windows with the same words everywhere.
 * Fills the row on phones so every window is one tap away.
 */
@Component({
  selector: 'app-period-picker',
  standalone: true,
  imports: [SegmentedComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-segmented
      [options]="options()"
      [value]="value()"
      [label]="label()"
      [fill]="true"
      (valueChange)="$event && valueChange.emit($event)"
    />
  `,
  styles: `
    :host {
      display: inline-flex;
      min-width: 0;
      max-width: 100%;
    }
    @media (max-width: 640px) {
      :host {
        display: flex;
        width: 100%;
      }
    }
  `,
})
export class PeriodPickerComponent {
  readonly periods = input<readonly PeriodDays[]>([42, 90, 182, 365]);
  /** `null` when the page shows a custom range: no window is marked. */
  readonly value = input.required<PeriodDays | null>();
  readonly label = input('PERIOD.LABEL');
  readonly valueChange = output<PeriodDays>();

  readonly options = computed<SegmentedOption<PeriodDays | null>[]>(() =>
    this.periods().map((days) => ({ value: days, label: PERIOD_LABEL_KEYS[days] })),
  );
}
