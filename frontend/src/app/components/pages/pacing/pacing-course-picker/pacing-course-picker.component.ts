import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Race } from '../../../../services/race.service';
import { GpxUploadZoneComponent } from '../gpx-upload-zone/gpx-upload-zone.component';
import { GpxCourse } from '../gpx-course.util';
import { CourseLeg, PacingFormStore } from '../pacing-form.store';

/** The course of each leg: the files of the linked race, or the athlete's own. */
@Component({
  selector: 'app-pacing-course-picker',
  standalone: true,
  imports: [GpxUploadZoneComponent, TranslatePipe],
  templateUrl: './pacing-course-picker.component.html',
  styleUrl: './pacing-course-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingCoursePickerComponent {
  readonly form = inject(PacingFormStore);
  readonly race = input<Race | null>(null);
  readonly raceLoading = input(false);
  readonly courseSelected = output<void>();

  /** The legs of the linked race and whether it has a course file for them. */
  readonly raceLegs = computed(() => {
    const race = this.race();
    if (!race) return [];
    return [
      { label: 'PACING.GPX_INDICATOR_BIKE', needed: this.form.needsBike(), has: race.hasBikeGpx },
      { label: 'PACING.GPX_INDICATOR_RUN', needed: this.form.needsRun(), has: race.hasRunGpx },
    ].filter((leg) => leg.needed);
  });

  select(leg: CourseLeg, course: GpxCourse): void {
    this.form.setCourse(leg, course);
    this.courseSelected.emit();
  }
}
