import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { FORM_ADVICE_KEYS, FORM_LABEL_KEYS, FormSnapshot } from '../dashboard-form.utils';
import { WellnessReadiness } from '../dashboard-wellness-card/wellness.utils';

/** Arc length of the 270° gauge (r = 50) and the TSB range it spans. */
const GAUGE_ARC = 235.6;
const TSB_MIN = -30;
const TSB_MAX = 25;

/** Form (TSB) gauge with fitness, fatigue and ramp rate: "how ready am I today?". */
@Component({
  selector: 'app-dashboard-readiness-card',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-readiness-card.component.html',
  styleUrl: './dashboard-readiness-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardReadinessCardComponent {
  @Input({ required: true }) form!: FormSnapshot;
  /** Wellness signal (HRV / resting HR vs 7-day baseline), shown when a recent reading exists. */
  @Input() wellness: WellnessReadiness | null = null;

  readonly gaugeTrack = `${GAUGE_ARC} 314.16`;

  get gaugeValue(): string {
    const tsb = this.form.tsb ?? TSB_MIN;
    const f = Math.min(Math.max((tsb - TSB_MIN) / (TSB_MAX - TSB_MIN), 0), 1);
    return `${(GAUGE_ARC * f).toFixed(1)} 314.16`;
  }

  get labelKey(): string {
    return this.form.state ? FORM_LABEL_KEYS[this.form.state] : 'DASHBOARD.READINESS_NO_DATA';
  }

  get adviceKey(): string {
    return this.form.state
      ? FORM_ADVICE_KEYS[this.form.state]
      : 'DASHBOARD.READINESS_ADVICE_NO_DATA';
  }

  abs(v: number | null): number {
    return Math.abs(v ?? 0);
  }

  /** Changes under 0.05 read as flat. */
  isFlat(v: number | null): boolean {
    return v == null || Math.abs(v) < 0.05;
  }
}
