import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { SportIconComponent } from '../../../../../../shared/sport-icon/sport-icon.component';
import { ParticipantStackComponent } from '../participant-stack.component';
import { RaceRow, SeasonMonth } from '../race-goals.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';

/**
 * Season at a glance: one cell per month (Nov → Oct), races listed inside their month.
 * Cells never overlap, so every race name stays readable; empty months collapse on mobile.
 */
@Component({
  selector: 'app-season-board',
  standalone: true,
  imports: [DatePipe, TranslateModule, SportIconComponent, ParticipantStackComponent],
  templateUrl: './season-board.component.html',
  styleUrl: './season-board.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonBoardComponent {
  readonly months = input.required<SeasonMonth[]>();
  readonly selectRace = output<RaceRow>();

  readonly locale = uiLocale();
}
