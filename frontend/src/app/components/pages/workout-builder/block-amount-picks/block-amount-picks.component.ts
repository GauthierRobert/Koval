import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LegSport } from '../../../shared/workout-sheet/workout-sheet.model';

interface Pick {
  value: number;
  label: string;
}

const minutes = (m: number): Pick => ({ value: m * 60, label: `${m} min` });
const meters = (m: number): Pick => ({
  value: m,
  label: m >= 1000 ? `${m / 1000} km` : `${m} m`,
});

/** Usual repeat lengths per sport: time for bike and run, metres for swim and run. */
const DURATION_PICKS: Record<LegSport, Pick[]> = {
  CYCLING: [1, 2, 3, 5, 8, 10, 12, 15, 20, 30].map(minutes),
  RUNNING: [1, 2, 3, 5, 8, 10, 15, 20].map(minutes),
  SWIMMING: [],
};
const DISTANCE_PICKS: Record<LegSport, Pick[]> = {
  CYCLING: [],
  RUNNING: [200, 400, 800, 1000, 1600, 2000, 3000, 5000].map(meters),
  SWIMMING: [25, 50, 75, 100, 150, 200, 300, 400].map(meters),
};

/** One-tap durations and distances; picking one clears the other measure. */
@Component({
  selector: 'app-block-amount-picks',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './block-amount-picks.component.html',
  styleUrl: './block-amount-picks.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockAmountPicksComponent {
  @Input() sport: LegSport | null = null;
  @Input() durationSeconds = 0;
  @Input() distanceMeters: number | null = null;
  @Output() durationPicked = new EventEmitter<number>();
  @Output() distancePicked = new EventEmitter<number>();

  get durationPicks(): Pick[] {
    return this.sport ? DURATION_PICKS[this.sport] : [];
  }

  get distancePicks(): Pick[] {
    return this.sport ? DISTANCE_PICKS[this.sport] : [];
  }
}
