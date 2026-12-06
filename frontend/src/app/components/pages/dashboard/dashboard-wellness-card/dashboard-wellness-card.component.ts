import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { WellnessAverages, WellnessTrend } from '../../../../services/wellness.service';
import { sparklinePoints } from './wellness.utils';
import { WellnessLogModalComponent } from './wellness-log-modal/wellness-log-modal.component';

type WellnessWindow = 7 | 28;

interface MetricTile {
  key: 'hrvRmssd' | 'restingHr' | 'sleepHours';
  labelKey: string;
  unit: string;
  digits: string;
}

const SPARK_W = 100;
const SPARK_H = 24;

/** Today's wellness log and the 7/28-day trend of HRV, resting HR, sleep and how it feels. */
@Component({
  selector: 'app-dashboard-wellness-card',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, WellnessLogModalComponent],
  templateUrl: './dashboard-wellness-card.component.html',
  styleUrl: './dashboard-wellness-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardWellnessCardComponent {
  /** Null when the trend could not be loaded. */
  @Input({ required: true }) trend!: WellnessTrend | null;
  @Input({ required: true }) todayKey!: string;

  readonly sparkViewBox = `0 0 ${SPARK_W} ${SPARK_H}`;
  readonly windows: WellnessWindow[] = [7, 28];
  readonly tiles: MetricTile[] = [
    { key: 'hrvRmssd', labelKey: 'WELLNESS.HRV', unit: 'ms', digits: '1.0-0' },
    { key: 'restingHr', labelKey: 'WELLNESS.RESTING_HR', unit: 'bpm', digits: '1.0-0' },
    { key: 'sleepHours', labelKey: 'WELLNESS.SLEEP', unit: 'h', digits: '1.0-1' },
  ];
  readonly feelings: { key: keyof WellnessAverages; labelKey: string }[] = [
    { key: 'fatigue', labelKey: 'WELLNESS.FATIGUE' },
    { key: 'soreness', labelKey: 'WELLNESS.SORENESS' },
    { key: 'stress', labelKey: 'WELLNESS.STRESS' },
    { key: 'mood', labelKey: 'WELLNESS.MOOD' },
  ];

  range: WellnessWindow = 7;
  logOpen = false;

  get hasData(): boolean {
    return !!this.trend && this.trend.entries.length > 0;
  }

  get todayEntry() {
    return this.trend?.latest?.date === this.todayKey ? this.trend.latest : null;
  }

  get averages(): WellnessAverages | null {
    if (!this.trend) return null;
    return this.range === 7 ? this.trend.last7 : this.trend.last28;
  }

  /** Sparkline of the window (the last 7 or 28 days). */
  spark(key: MetricTile['key']): string {
    if (!this.trend) return '';
    const from = new Date(`${this.todayKey}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() - (this.range - 1));
    const fromKey = from.toISOString().slice(0, 10);
    const entries = this.trend.entries.filter((e) => e.date >= fromKey);
    return sparklinePoints(entries, key, SPARK_W, SPARK_H);
  }

  avg(key: keyof WellnessAverages): number | null {
    const v = this.averages?.[key];
    return typeof v === 'number' && key !== 'entries' ? v : null;
  }
}
