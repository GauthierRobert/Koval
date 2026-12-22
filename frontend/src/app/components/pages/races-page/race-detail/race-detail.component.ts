import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { gpxAcceptAttribute } from '../../pacing/gpx-course.util';
import { countryName } from '../country-name';
import { uiLocale } from '../../../../utils/locale.util';
import {
  canSimulate,
  countdownKey,
  daysUntil,
  disciplineIcon,
  getDisciplineDistanceKm,
  getGpxDisciplines,
  getLoopCount,
  hasGpx,
  missingGpxDisciplines,
  raceDate,
  raceSportIcon,
  totalDistanceKm,
} from '../races-page.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Closer to the race, a new plan no longer helps: its briefing does. */
const MIN_PLAN_DAYS = 14;

export interface GpxEvent {
  race: Race;
  discipline: string;
  event: Event;
}

/** Everything about one race: key facts, course files, and what to do next. */
@Component({
  selector: 'app-race-detail',
  standalone: true,
  imports: [
    LoadErrorComponent,
    IconComponent,
    DatePipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
  ],
  templateUrl: './race-detail.component.html',
  styleUrl: './race-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceDetailComponent {
  private readonly translate = inject(TranslateService);

  readonly race = input.required<Race>();
  /** The athlete's goal for this race, when there is one. */
  readonly goalId = input<string | null>(null);
  /** False while only the light catalog entry is known: distances and files are loading. */
  readonly complete = input(true);
  /** Its details could not be loaded. */
  readonly failed = input(false);
  readonly canEdit = input(false);
  /** False when the surface around it (the sheet on phones) already shows name, date and place. */
  readonly heading = input(true);
  /** Uploads in progress, keyed `<raceId>_<discipline>`. */
  readonly uploading = input<Record<string, boolean>>({});
  /** Why a file was refused, same keys. */
  readonly gpxErrors = input<Record<string, string>>({});

  readonly addToGoals = output<Race>();
  readonly edit = output<Race>();
  readonly gpxSelected = output<GpxEvent>();
  readonly loopsChange = output<GpxEvent>();
  readonly retry = output<void>();

  readonly accept = gpxAcceptAttribute();
  readonly locale = uiLocale();
  readonly disciplineIcon = disciplineIcon;
  readonly countdownKey = countdownKey;
  readonly hasGpx = hasGpx;
  readonly getLoopCount = getLoopCount;
  readonly getDisciplineDistanceKm = getDisciplineDistanceKm;

  readonly date = computed(() => raceDate(this.race().scheduledDate));
  readonly days = computed(() => daysUntil(this.race().scheduledDate));
  /** What to do next: make it a goal, train for it, then get ready for the day. */
  readonly step = computed<'goal' | 'plan' | 'briefing'>(() => {
    if (!this.goalId()) return 'goal';
    const days = this.days();
    return days !== null && days >= MIN_PLAN_DAYS ? 'plan' : 'briefing';
  });
  readonly country = computed(() => countryName(this.race().country ?? ''));
  readonly icon = computed(() => raceSportIcon(this.race().sport));
  readonly disciplines = computed(() => getGpxDisciplines(this.race()));
  readonly totalKm = computed(() => totalDistanceKm(this.race()));
  readonly simulable = computed(() => canSimulate(this.race()));
  /** A file is missing and only whoever added the race may add it: use your own instead. */
  readonly ownFileOnly = computed(() => {
    const missing = missingGpxDisciplines(this.race());
    return missing.length > 0 && !missing.some((d) => this.canUpload(d));
  });
  /** What the course files are for, or which one is missing. */
  readonly simulateHint = computed(() => {
    if (this.ownFileOnly()) return this.translate.instant('RACES.SIMULATE_OWN_FILE');
    const missing = missingGpxDisciplines(this.race()).map((d) =>
      this.translate.instant('RACES.DISCIPLINE_' + d.toUpperCase()).toLowerCase(),
    );
    return missing.length === 0
      ? this.translate.instant('RACES.COURSE_HINT')
      : this.translate.instant('RACES.SIMULATE_MISSING_GPX', { missing: missing.join(' + ') });
  });

  /**
   * The server's rule: whoever added the race manages its files; a race without an author takes a
   * first file from anyone.
   */
  canUpload(discipline: string): boolean {
    const race = this.race();
    return this.canEdit() || (!race.createdBy && !hasGpx(race, discipline));
  }

  gpxError(discipline: string): string {
    return this.gpxErrors()[this.race().id + '_' + discipline] ?? '';
  }

  isUploading(discipline: string): boolean {
    return !!this.uploading()[this.race().id + '_' + discipline];
  }
}
