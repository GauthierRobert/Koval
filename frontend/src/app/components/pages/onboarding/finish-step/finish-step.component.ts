import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { cguUrl } from '../../../../utils/locale.util';
import { formatPace } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { THRESHOLD_SPECS, ThresholdKey, ThresholdValues } from '../onboarding.model';

/** Last step: review the thresholds, optional body weight, and the terms. */
@Component({
  selector: 'app-finish-step',
  standalone: true,
  imports: [TranslatePipe, IconComponent, SportIconComponent],
  templateUrl: './finish-step.component.html',
  styleUrl: './finish-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinishStepComponent {
  readonly values = input.required<ThresholdValues>();
  readonly estimated = input<ReadonlySet<ThresholdKey>>(new Set());
  readonly weightKg = input<number | null>(null);
  readonly cguAccepted = input(false);
  readonly showErrors = input(false);
  readonly weightChange = output<number | null>();
  readonly cguChange = output<boolean>();
  readonly edit = output<ThresholdKey>();

  readonly cguUrl = cguUrl();

  readonly rows = computed(() =>
    Object.values(THRESHOLD_SPECS).map((spec) => {
      const v = this.values()[spec.key];
      const display =
        v == null
          ? null
          : spec.kind === 'power'
            ? `${v} ${spec.unit}`
            : `${formatPace(v)} ${spec.unit}`;
      return { spec, display };
    }),
  );

  readonly weightInvalid = computed(() => {
    const w = this.weightKg();
    return w != null && (w < 30 || w > 200);
  });

  onWeight(raw: string): void {
    const n = raw.trim() === '' ? null : Math.round(Number(raw));
    this.weightChange.emit(n != null && Number.isFinite(n) ? n : null);
  }
}
