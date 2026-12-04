import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { parseNotation, parseNotationToSets } from '../../../../services/workout-notation-parser';
import {
  DEMO_NOTATION,
  PROFILE_MAX_PCT,
  ZONE_LEGEND,
  cadenceLane,
  formatClock,
  setBrackets,
  summarize,
  timeTicks,
  toBars,
} from './workout-profile.model';

/** Demo FTP used to turn the session's intensity into watts and kilojoules. */
const DEMO_FTP_WATTS = 280;

/**
 * Landing-page hero graphic. The session is a single line of workout notation, parsed by the
 * same parser the workout builder uses; bars, set brackets, cadence lane and metrics all come
 * from that parse, nothing is drawn by hand.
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
  private readonly blocks = parseNotation(DEMO_NOTATION).blocks;

  readonly notation = DEMO_NOTATION;
  readonly bars = toBars(this.blocks);
  readonly cadence = cadenceLane(this.blocks);
  readonly brackets = setBrackets(parseNotationToSets(DEMO_NOTATION));
  readonly ticks = timeTicks(this.blocks, 15 * 60);
  readonly ftpLinePct = (100 / PROFILE_MAX_PCT) * 100;
  readonly zones = ZONE_LEGEND;

  readonly ftp = DEMO_FTP_WATTS;
  readonly summary = summarize(DEMO_NOTATION, DEMO_FTP_WATTS);
  readonly duration = formatClock(this.summary.durationSeconds);
  readonly aboveFtp = formatClock(this.summary.aboveFtpSeconds);
  readonly normalizedPower = this.summary.intensity * DEMO_FTP_WATTS;
}
