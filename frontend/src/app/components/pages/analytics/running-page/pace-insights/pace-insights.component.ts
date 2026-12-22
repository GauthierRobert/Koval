import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CriticalSpeed, RacePrediction } from '../../../../../services/running-analytics.service';
import { formatDay, formatPace, formatRaceTime } from '../running.utils';
import { formatEffortDuration } from '../../../../../utils/effort-duration.util';

export type ApplyState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * What the pace curve says: a better threshold pace when critical speed shows one (saved in one
 * click), critical speed and D′, and race-time predictions.
 */
@Component({
  selector: 'app-pace-insights',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './pace-insights.component.html',
  styleUrl: './pace-insights.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaceInsightsComponent {
  readonly criticalSpeed = input<CriticalSpeed | null>(null);
  readonly predictions = input<RacePrediction[]>([]);
  readonly currentThreshold = input<number | null>(null);
  readonly suggestedThreshold = input<number | null>(null);
  readonly applyState = input<ApplyState>('idle');
  readonly apply = output<void>();

  readonly pace = formatPace;
  readonly raceTime = formatRaceTime;
  readonly day = formatDay;
  readonly duration = formatEffortDuration;
}
