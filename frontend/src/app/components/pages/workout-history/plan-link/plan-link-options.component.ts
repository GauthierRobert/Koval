import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LinkCandidate } from '../../../../services/history.service';
import { formatDayHeader } from '../../../../utils/date.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { formatShortDuration } from '../history-list.utils';
import { matchLabelKey, matchReasonKeys } from './plan-link.store';

/** The planned workouts an activity may have been, best match first: pick one. */
@Component({
  selector: 'app-plan-link-options',
  standalone: true,
  imports: [IconComponent, SportIconComponent, TranslatePipe],
  templateUrl: './plan-link-options.component.html',
  styleUrl: './plan-link-options.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanLinkOptionsComponent {
  readonly candidates = input.required<LinkCandidate[]>();
  readonly selectedId = input<string | null>(null);
  readonly picked = output<string>();

  readonly matchLabelKey = matchLabelKey;
  readonly matchReasonKeys = matchReasonKeys;

  /** "Tue 1 Dec · 1h 6m" */
  meta(c: LinkCandidate): string {
    const day = formatDayHeader(c.scheduledDate);
    return c.plannedDurationSeconds
      ? `${day} · ${formatShortDuration(c.plannedDurationSeconds)}`
      : day;
  }
}
