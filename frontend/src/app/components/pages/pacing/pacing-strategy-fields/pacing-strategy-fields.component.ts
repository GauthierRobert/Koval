import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AthleteProfile } from '../../../../services/pacing.service';
import {
  formatMinSec,
  needsBike,
  needsRun,
  needsSwim,
  targetPaceSec,
  targetPowerWatts,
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
  imports: [FormsModule, TranslatePipe],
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

  @Output() profileChange = new EventEmitter<AthleteProfile>();
  @Output() targetPowerPctChange = new EventEmitter<number | null>();
  @Output() targetPacePctChange = new EventEmitter<number | null>();

  readonly needsBike = needsBike;
  readonly needsRun = needsRun;
  readonly needsSwim = needsSwim;
  readonly formatMinSec = formatMinSec;
  readonly targetPowerWatts = targetPowerWatts;
  readonly targetPaceSec = targetPaceSec;
  readonly nutritionOptions: Nutrition[] = ['MIXED', 'GELS', 'DRINK', 'SOLID'];
  readonly powerGuide = POWER_GUIDE;

  patch(change: Partial<AthleteProfile>): void {
    this.profileChange.emit({ ...this.profile, ...change });
  }

  pct(value: number | string | null): number | null {
    const n = Number(value);
    return value === null || value === '' || !Number.isFinite(n) || n <= 0 ? null : n;
  }
}
