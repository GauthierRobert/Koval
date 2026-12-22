import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ActiveSessionState } from '../../../../services/workout-execution.service';
import { isFreeRide } from '../../../../services/free-ride';
import { IconComponent } from '../../../shared/icon/icon.component';
import { localCareerStore } from '../grandma-game/engine/career';
import { DEFAULT_START, RouteStart } from '../grandma-game/maps/world/world-starts';
import { CareerCardComponent } from '../grandma-game/ui/career-card/career-card.component';
import { StartPickerComponent } from '../grandma-game/ui/start-picker/start-picker.component';
import { RideChartComponent } from '../ride-chart/ride-chart.component';
import { RideChoice, RideChoicesComponent } from '../ride-choices/ride-choices.component';
import type { RideView } from '../ride-view';
import { RovingRadiosDirective } from '../roving-radios.directive';

/**
 * The start screen of the home trainer: what to ride (a free ride or a workout), how to
 * ride it (with grandma or on the data screen, and where in her world), the sensors, and one
 * Start button. Over the grandma ride it reads like a game's title screen.
 */
@Component({
  selector: 'app-ride-setup',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RideChoicesComponent,
    TranslatePipe,
    IconComponent,
    RideChartComponent,
    StartPickerComponent,
    CareerCardComponent,
    RovingRadiosDirective,
  ],
  templateUrl: './ride-setup.component.html',
  styleUrl: './ride-setup.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideSetupComponent {
  @Input({ required: true }) state!: ActiveSessionState;
  @Input() view: RideView = 'game';
  /** Where in the world the grandma ride starts. */
  @Input() startPlace: RouteStart = DEFAULT_START;
  @Input() ftp: number | null = null;
  /** Number of paired sensors sending data. */
  @Input() connectedSensors = 0;
  /** The ride world is still being built: Start waits for it. */
  @Input() loading = false;
  /** The game's strings are loaded: its route picker is only shown with them. */
  @Input() gameStrings = true;
  @Output() viewChange = new EventEmitter<RideView>();
  @Output() startPlaceChange = new EventEmitter<RouteStart>();
  @Output() freeRide = new EventEmitter<void>();
  /** A workout was picked, from the plan or the library. */
  @Output() ride = new EventEmitter<RideChoice>();
  @Output() start = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() openDevices = new EventEmitter<void>();

  /** The rider's career with grandma, as it stands when the start screen opens. */
  readonly career = localCareerStore().load();

  get free(): boolean {
    return isFreeRide(this.state.training);
  }

  /** The grandma ride needs power: cycling only. */
  get canPlay(): boolean {
    return this.state.training?.sportType === 'CYCLING';
  }

  get totalMinutes(): number {
    return Math.round(
      this.state.flatBlocks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0) / 60,
    );
  }
}
