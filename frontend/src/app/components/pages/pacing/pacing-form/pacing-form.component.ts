import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PacingContext } from '../../../../services/pacing.service';
import { Race } from '../../../../services/race.service';
import { DisciplineSelectorComponent } from '../discipline-selector/discipline-selector.component';
import { LinkedRaceContext } from '../linked-race.store';
import { PacingAthleteFieldsComponent } from '../pacing-athlete-fields/pacing-athlete-fields.component';
import { PacingCoursePickerComponent } from '../pacing-course-picker/pacing-course-picker.component';
import { PacingFormStore } from '../pacing-form.store';
import { PacingRaceBannerComponent } from '../pacing-race-banner/pacing-race-banner.component';
import { PacingStrategyFieldsComponent } from '../pacing-strategy-fields/pacing-strategy-fields.component';

/** The numbered steps that lead to a plan, and the button that makes it. */
@Component({
  selector: 'app-pacing-form',
  standalone: true,
  imports: [
    TranslatePipe,
    DisciplineSelectorComponent,
    PacingAthleteFieldsComponent,
    PacingCoursePickerComponent,
    PacingRaceBannerComponent,
    PacingStrategyFieldsComponent,
  ],
  templateUrl: './pacing-form.component.html',
  styleUrl: './pacing-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingFormComponent {
  readonly form = inject(PacingFormStore);

  readonly race = input<Race | null>(null);
  readonly raceStatus = input<LinkedRaceContext['status'] | null>(null);
  /** Where the fatigue-resistance and wind defaults come from. */
  readonly context = input<PacingContext | null>(null);
  readonly loading = input(false);
  /** What is still missing before a plan can be made. */
  readonly blocked = input<string | null>(null);
  readonly error = input<string | null>(null);

  readonly retryRace = output<void>();
  readonly courseSelected = output<void>();
  readonly generate = output<void>();

  readonly raceLoading = computed(() => this.raceStatus() === 'loading');
  readonly showCourse = computed(() => this.form.needsBike() || this.form.needsRun());
}
