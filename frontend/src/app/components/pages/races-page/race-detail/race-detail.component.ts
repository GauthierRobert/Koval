import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import {
  canSimulate,
  daysUntil,
  disciplineIcon,
  getDisciplineDistanceKm,
  getGpxDisciplines,
  getLoopCount,
  gpxCount,
  gpxTotal,
  hasGpx,
  missingGpxDisciplines,
  raceDate,
  raceSportIcon,
  totalDistanceKm,
} from '../races-page.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

export interface GpxEvent {
  race: Race;
  discipline: string;
  event: Event;
}

/** Everything about one race: key facts, course files, and what to do next. */
@Component({
  selector: 'app-race-detail',
  standalone: true,
  imports: [IconComponent, DatePipe, DecimalPipe, RouterLink, TranslatePipe, SportIconComponent],
  templateUrl: './race-detail.component.html',
  styleUrl: './race-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceDetailComponent {
  private readonly translate = inject(TranslateService);

  readonly race = input.required<Race>();
  readonly inGoals = input(false);
  readonly canEdit = input(false);
  /** Uploads in progress, keyed `<raceId>_<discipline>`. */
  readonly uploading = input<Record<string, boolean>>({});

  readonly addToGoals = output<Race>();
  readonly edit = output<Race>();
  readonly gpxSelected = output<GpxEvent>();
  readonly loopsChange = output<GpxEvent>();

  readonly locale = uiLocale();
  readonly disciplineIcon = disciplineIcon;
  readonly hasGpx = hasGpx;
  readonly getLoopCount = getLoopCount;
  readonly getDisciplineDistanceKm = getDisciplineDistanceKm;

  readonly date = computed(() => raceDate(this.race().scheduledDate));
  readonly days = computed(() => daysUntil(this.race().scheduledDate));
  readonly icon = computed(() => raceSportIcon(this.race().sport));
  readonly disciplines = computed(() => getGpxDisciplines(this.race()));
  readonly totalKm = computed(() => totalDistanceKm(this.race()));
  readonly gpx = computed(() => ({ count: gpxCount(this.race()), total: gpxTotal(this.race()) }));
  readonly simulable = computed(() => canSimulate(this.race()));
  readonly simulateHint = computed(() => {
    const missing = missingGpxDisciplines(this.race());
    return missing.length === 0
      ? ''
      : this.translate.instant('RACES.SIMULATE_MISSING_GPX', { missing: missing.join(' / ') });
  });

  isUploading(discipline: string): boolean {
    return !!this.uploading()[this.race().id + '_' + discipline];
  }
}
