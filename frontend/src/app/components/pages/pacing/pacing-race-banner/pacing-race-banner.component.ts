import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { LinkedRaceContext } from '../linked-race.store';

/** Which race the plan is for, or why it could not be loaded. Renders nothing without a race. */
@Component({
  selector: 'app-pacing-race-banner',
  standalone: true,
  imports: [LoadErrorComponent, TranslatePipe],
  templateUrl: './pacing-race-banner.component.html',
  styleUrl: './pacing-race-banner.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingRaceBannerComponent {
  readonly race = input<Race | null>(null);
  readonly status = input<LinkedRaceContext['status'] | null>(null);
  readonly retry = output<void>();
}
