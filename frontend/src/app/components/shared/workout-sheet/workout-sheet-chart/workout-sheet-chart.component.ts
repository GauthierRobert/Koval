import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SheetChartGroup, SheetSport } from '../workout-sheet.model';

/**
 * Workout profile sized in the unit the workout is written in: bar width is metres for swim and
 * time otherwise, height is intensity, colour is stroke, zone or sport. One group per set.
 */
@Component({
  selector: 'app-workout-sheet-chart',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './workout-sheet-chart.component.html',
  styleUrl: './workout-sheet-chart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSheetChartComponent {
  @Input({ required: true }) groups: SheetChartGroup[] = [];
  @Input({ required: true }) sport: SheetSport = 'CYCLING';

  get captionKey(): string {
    if (this.sport === 'SWIMMING') return 'WORKOUT_SHEET.CHART_CAPTION_SWIM';
    if (this.sport === 'BRICK') return 'WORKOUT_SHEET.CHART_CAPTION_BRICK';
    return 'WORKOUT_SHEET.CHART_CAPTION_TIME';
  }
}
