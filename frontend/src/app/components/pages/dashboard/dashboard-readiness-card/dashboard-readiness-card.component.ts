import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { gaugePercent } from '../../../../utils/form-zone.util';
import { FormSnapshot } from '../dashboard-form.utils';
import { SignedPipe } from '../../../shared/format/signed.pipe';

/** Arc length of the 270° gauge (r = 50). */
const GAUGE_ARC = 235.6;

/** Form (TSB) gauge with fitness, fatigue and their 7-day change: "how ready am I today?". */
@Component({
  selector: 'app-dashboard-readiness-card',
  standalone: true,
  imports: [SignedPipe, DecimalPipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-readiness-card.component.html',
  styleUrl: './dashboard-readiness-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardReadinessCardComponent {
  @Input({ required: true }) form!: FormSnapshot;

  readonly gaugeTrack = `${GAUGE_ARC} 314.16`;

  get gaugeValue(): string {
    const share = this.form.tsb === null ? 0 : gaugePercent(this.form.tsb) / 100;
    return `${(GAUGE_ARC * share).toFixed(1)} 314.16`;
  }

  get labelKey(): string {
    return this.form.state
      ? `FORM.ZONE_${this.form.state.toUpperCase()}`
      : 'DASHBOARD.READINESS_NO_DATA';
  }

  get adviceKey(): string {
    return this.form.state
      ? `FORM.ZONE_LINE_${this.form.state.toUpperCase()}`
      : 'DASHBOARD.READINESS_ADVICE_NO_DATA';
  }

  /** "+6", "0", "−12". */
  signed(v: number): string {
    const rounded = Math.round(v);
    if (rounded === 0) return '0';
    return (rounded > 0 ? '+' : '−') + Math.abs(rounded);
  }

  abs(v: number | null): number {
    return Math.abs(v ?? 0);
  }

  deltaKey(v: number | null): string {
    if (this.isFlat(v)) return 'DASHBOARD.READINESS_DELTA_FLAT';
    return v! > 0 ? 'DASHBOARD.READINESS_DELTA_UP' : 'DASHBOARD.READINESS_DELTA_DOWN';
  }

  /** Changes under 0.05 read as flat. */
  isFlat(v: number | null): boolean {
    return v == null || Math.abs(v) < 0.05;
  }
}
