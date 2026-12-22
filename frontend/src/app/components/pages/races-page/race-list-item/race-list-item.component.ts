import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { countdownKey, daysUntil, raceDate, raceSportIcon } from '../races-page.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** One race in the catalog list: date, name, place, distance and days left. */
@Component({
  selector: 'app-race-list-item',
  standalone: true,
  imports: [IconComponent, DatePipe, TranslatePipe, SportIconComponent],
  templateUrl: './race-list-item.component.html',
  styleUrl: './race-list-item.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceListItemComponent {
  private readonly translate = inject(TranslateService);

  readonly race = input.required<Race>();
  readonly selected = input(false);
  readonly inGoals = input(false);
  readonly pick = output<Race>();

  readonly locale = uiLocale();
  readonly countdownKey = countdownKey;
  readonly date = computed(() => raceDate(this.race().scheduledDate));
  readonly days = computed(() => daysUntil(this.race().scheduledDate));
  readonly icon = computed(() => raceSportIcon(this.race().sport));
  /** "Hoorn, Netherlands": the list mixes countries. */
  readonly place = computed(() => {
    const { location, country } = this.race();
    const parts =
      location && country && location.includes(country) ? [location] : [location, country];
    return parts.filter(Boolean).join(', ') || this.translate.instant('RACES.COUNTRY_UNKNOWN');
  });
}
