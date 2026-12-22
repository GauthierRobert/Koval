import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RaceTextPipe } from '../../../shared/format/server-text.pipes';
import { TranslatePipe } from '@ngx-translate/core';
import { BriefingCourseSummary } from '../../../../services/race.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { disciplineIcon } from '../../races-page/races-page.utils';
import { formatDistance, formatGradient, segmentMarkers, SegmentMarker } from '../briefing-utils';

interface CourseView {
  course: BriefingCourseSummary;
  icon: 'CYCLING' | 'RUNNING' | 'SWIMMING';
  markers: SegmentMarker[];
}

/** One card per discipline: distance, climbing and where the key segments sit along the course. */
@Component({
  selector: 'app-briefing-course',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, SportIconComponent, RaceTextPipe],
  templateUrl: './briefing-course.component.html',
  styleUrl: './briefing-course.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BriefingCourseComponent {
  readonly courses = input.required<BriefingCourseSummary[]>();

  readonly views = computed<CourseView[]>(() =>
    this.courses().map((course) => ({
      course,
      icon: disciplineIcon(course.discipline),
      markers: segmentMarkers(course.keySegments, course.distanceM),
    })),
  );

  readonly formatDistance = formatDistance;
  readonly formatGradient = formatGradient;

  km(meters: number): string {
    return (meters / 1000).toFixed(1);
  }
}
