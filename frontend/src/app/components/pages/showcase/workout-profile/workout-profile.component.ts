import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import {
  DEMO_SESSION,
  PROFILE_MAX_PCT,
  formatClock,
  intensityFactor,
  mainSetSpan,
  timeTicks,
  toBars,
  trainingStressScore,
} from './workout-profile.model';

/** Demo FTP used to turn the session's intensity into watts. */
const DEMO_FTP_WATTS = 280;

/**
 * Landing-page hero graphic: the power profile of a real Koval session, drawn from its blocks.
 * Duration, TSS, IF and NP are computed from the same blocks, not typed in.
 */
@Component({
  selector: 'app-workout-profile',
  standalone: true,
  imports: [TranslateModule, DecimalPipe],
  templateUrl: './workout-profile.component.html',
  styleUrl: './workout-profile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutProfileComponent {
  readonly bars = toBars(DEMO_SESSION);
  readonly ticks = timeTicks(DEMO_SESSION, 15 * 60);
  readonly mainSet = mainSetSpan(DEMO_SESSION);
  readonly ftpLinePct = (100 / PROFILE_MAX_PCT) * 100;

  readonly duration = formatClock(DEMO_SESSION.reduce((sum, b) => sum + b.seconds, 0));
  readonly intensity = intensityFactor(DEMO_SESSION);
  readonly tss = trainingStressScore(DEMO_SESSION);
  readonly normalizedPower = this.intensity * DEMO_FTP_WATTS;
  readonly ftp = DEMO_FTP_WATTS;
}
