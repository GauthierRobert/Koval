import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AthleteProfile, PacingContext } from '../../../../services/pacing.service';
import {
  CompassPoint,
  COMPASS_POINTS,
  compassPoint,
  parseWindDirection,
} from '../../../../utils/wind.util';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { WindArrowComponent } from '../../../shared/wind-arrow/wind-arrow.component';
import { ThresholdFieldComponent } from '../../thresholds-page/threshold-field/threshold-field.component';
import {
  fatigueResistanceHint,
  formatMinSec,
  needsBike,
  needsRun,
  needsSwim,
  targetPaceSec,
  targetPowerWatts,
  windDirectionHint,
  windHint,
} from '../pacing-page.helpers';

type Nutrition = NonNullable<AthleteProfile['nutritionPreference']>;

/** Typical race intensity (% FTP) by distance and level, shown as a guide for triathletes. */
const POWER_GUIDE = [
  { key: 'TOOLTIP_SPRINT', ranges: ['80–85%', '90–95%', '95–105%'] },
  { key: 'TOOLTIP_OLYMPIC', ranges: ['70–80%', '82–88%', '90–95%'] },
  { key: 'TOOLTIP_70_3', ranges: ['65–75%', '78–84%', '85–90%'] },
  { key: 'TOOLTIP_IRONMAN', ranges: ['60–70%', '70–78%', '78–85%'] },
];

/** How the athlete wants to race: intensity targets, swim distance and fuelling. */
@Component({
  selector: 'app-pacing-strategy-fields',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    SegmentedComponent,
    ThresholdFieldComponent,
    WindArrowComponent,
  ],
  templateUrl: './pacing-strategy-fields.component.html',
  styleUrls: ['../pacing-fields.css', './pacing-strategy-fields.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingStrategyFieldsComponent {
  @Input({ required: true }) profile!: AthleteProfile;
  @Input() discipline = 'TRIATHLON';
  @Input() targetPowerPct: number | null = null;
  @Input() targetPacePct: number | null = null;
  @Input() idPrefix = 'pacing';
  /** Where the fatigue-resistance and wind defaults come from (shown as hints). */
  @Input() context: PacingContext | null = null;

  @Output() profileChange = new EventEmitter<AthleteProfile>();
  @Output() targetPowerPctChange = new EventEmitter<number | null>();
  @Output() targetPacePctChange = new EventEmitter<number | null>();

  readonly needsBike = needsBike;
  readonly needsRun = needsRun;
  readonly needsSwim = needsSwim;
  readonly formatMinSec = formatMinSec;
  readonly targetPowerWatts = targetPowerWatts;
  readonly targetPaceSec = targetPaceSec;
  readonly nutritionOptions: SegmentedOption<Nutrition>[] = (
    ['MIXED', 'GELS', 'DRINK', 'SOLID'] as const
  ).map((value) => ({ value, label: 'PACING.NUTRITION_' + value }));
  readonly powerGuide = POWER_GUIDE;
  readonly fatigueResistanceHint = fatigueResistanceHint;
  readonly windHint = windHint;
  readonly windDirectionHint = windDirectionHint;
  readonly compassPoints = COMPASS_POINTS;

  patch(change: Partial<AthleteProfile>): void {
    this.profileChange.emit({ ...this.profile, ...change });
  }

  /** Fatigue resistance shown as 0–100 in the form, stored as 0–1. */
  fatiguePct(): number | null {
    const fr = this.profile.fatigueResistance;
    return fr == null ? null : Math.round(fr * 100);
  }

  setFatiguePct(value: number | string | null): void {
    const n = Number(value);
    if (value === null || value === '' || !Number.isFinite(n)) return;
    this.patch({ fatigueResistance: Math.min(100, Math.max(0, n)) / 100 });
  }

  setWind(value: number | string | null): void {
    const n = Number(value);
    const valid = value !== null && value !== '' && Number.isFinite(n) && n >= 0;
    this.patch({ windSpeedKmh: valid ? Math.min(n, 120) : undefined });
  }

  /** The compass point nearest to the wind direction (a forecast gives an exact angle). */
  windPoint(): CompassPoint | null {
    const deg = this.profile.windDirectionDeg;
    return deg == null ? null : compassPoint(deg);
  }

  /** Direction the wind blows FROM (0–360°); empty = any direction (equivalent-headwind model). */
  setWindDirection(value: number | string | null): void {
    this.patch({ windDirectionDeg: parseWindDirection(value) });
  }

  pct(value: number | string | null): number | null {
    const n = Number(value);
    return value === null || value === '' || !Number.isFinite(n) || n <= 0 ? null : n;
  }
}
