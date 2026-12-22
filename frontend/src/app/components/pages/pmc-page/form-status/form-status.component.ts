import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { PmcDataPoint } from '../../../../services/metrics.service';
import { SignedPipe } from '../../../shared/format/signed.pipe';
import { FORM_BANDS, formZone, gaugePercent } from '../../../../utils/form-zone.util';

/** Today's form in words, on the form scale, and the three numbers behind it. */
@Component({
  selector: 'app-form-status',
  standalone: true,
  imports: [DecimalPipe, SignedPipe, TranslatePipe],
  templateUrl: './form-status.component.html',
  styleUrl: './form-status.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormStatusComponent {
  readonly today = input.required<PmcDataPoint>();
  /** The same values 7 days ago, for the fitness trend. */
  readonly weekAgo = input<PmcDataPoint | null>(null);

  readonly bands = FORM_BANDS.map((b) => ({
    ...b,
    key: b.zone.toUpperCase(),
    width: b.max - b.min,
  }));

  readonly vm = computed(() => {
    const t = this.today();
    const zone = formZone(t.tsb);
    const ago = this.weekAgo();
    return {
      zone,
      zoneKey: zone.toUpperCase(),
      gauge: gaugePercent(t.tsb),
      ctl: t.ctl,
      atl: t.atl,
      tsb: t.tsb,
      ctlDelta: ago ? t.ctl - ago.ctl : null,
    };
  });
}
