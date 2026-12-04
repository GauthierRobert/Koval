import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { formatTimeMS } from '../../../../../shared/format/format.utils';

/** Workout essentials shown over the game in immersive mode (the dashboard is hidden). */
@Component({
  selector: 'app-workout-strip',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './workout-strip.component.html',
  styleUrl: './workout-strip.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutStripComponent {
  @Input() blockLabel = '';
  @Input() blockRemainingSeconds = 0;
  @Input() nextBlockLabel = '';
  @Input() heartRate = 0;
  @Input() cadence = 0;
  @Input() paused = false;

  get remaining(): string {
    return formatTimeMS(this.blockRemainingSeconds);
  }
}
