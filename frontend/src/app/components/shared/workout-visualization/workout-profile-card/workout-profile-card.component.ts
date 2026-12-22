import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { Training } from '../../../../models/training.model';
import { AuthService } from '../../../../services/auth.service';
import { ZoneSystem } from '../../../../services/zone';
import { formatDuration } from '../../format/format.utils';
import { sportUnitFor } from '../workout-visualization.utils';
import { WorkoutChartBarComponent } from '../workout-chart-bar/workout-chart-bar.component';
import { ZoneShare } from '../zone-shares.util';

/** The workout's chart, in % or in the athlete's own watts or pace, and its time in zones. */
@Component({
  selector: 'app-workout-profile-card',
  standalone: true,
  imports: [TranslatePipe, WorkoutChartBarComponent],
  templateUrl: './workout-profile-card.component.html',
  styleUrl: './workout-profile-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutProfileCardComponent {
  readonly training = input.required<Training>();
  readonly zoneSystem = input<ZoneSystem | null>(null);
  readonly zones = input<ZoneShare[]>([]);

  readonly user = toSignal(inject(AuthService).user$, { initialValue: null });
  readonly wantsAbsolute = signal(false);

  /** Suffix of the sport-aware chart title/subtitle i18n keys (CHART_TITLE_CYCLING, ...). */
  readonly sportKey = computed(() => this.training().sportType ?? 'CYCLING');

  /** The sport's own unit, or null when the athlete has no reference value to convert with. */
  readonly unit = computed(() => {
    const user = this.user();
    const reference = {
      CYCLING: user?.ftp,
      RUNNING: user?.functionalThresholdPace,
      SWIMMING: user?.criticalSwimSpeed,
      BRICK: null,
    }[this.sportKey()];
    return reference ? sportUnitFor(this.training()) : null;
  });

  readonly absolute = computed(() => this.wantsAbsolute() && !!this.unit());

  readonly formatDuration = formatDuration;
}
