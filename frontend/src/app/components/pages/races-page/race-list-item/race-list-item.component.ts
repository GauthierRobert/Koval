import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import {
  daysUntil,
  formatKm,
  gpxCount,
  gpxTotal,
  raceDate,
  raceSportIcon,
} from '../races-page.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** One race in the catalog list: date, name, place, distances and readiness (GPX). */
@Component({
  selector: 'app-race-list-item',
  standalone: true,
  imports: [IconComponent, DatePipe, TranslatePipe, SportIconComponent],
  templateUrl: './race-list-item.component.html',
  styleUrl: './race-list-item.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceListItemComponent {
  readonly race = input.required<Race>();
  readonly selected = input(false);
  readonly inGoals = input(false);
  readonly pick = output<Race>();

  readonly locale = uiLocale();
  readonly formatKm = formatKm;
  readonly date = computed(() => raceDate(this.race().scheduledDate));
  readonly days = computed(() => daysUntil(this.race().scheduledDate));
  readonly icon = computed(() => raceSportIcon(this.race().sport));
  readonly gpx = computed(() => ({ count: gpxCount(this.race()), total: gpxTotal(this.race()) }));
}
