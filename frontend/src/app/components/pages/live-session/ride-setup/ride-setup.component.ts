import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ActiveSessionState } from '../../../../services/workout-execution.service';
import { isFreeRide } from '../../../../services/free-ride';
import { IconComponent } from '../../../shared/icon/icon.component';
import { localCareerStore } from '../grandma-game/engine/career';
import { loadCookieTotal } from '../grandma-game/engine/cookie-jar';
import { MapId } from '../grandma-game/maps/map-types';
import { ROUTE_MAPS } from '../grandma-game/maps/route-catalog';
import { CareerCardComponent } from '../grandma-game/ui/career-card/career-card.component';
import { RouteSummary, summarize } from '../grandma-game/ui/map-geometry';
import { RoutePickerComponent } from '../grandma-game/ui/route-picker/route-picker.component';
import { RideChartComponent } from '../ride-chart/ride-chart.component';

export type RideView = 'game' | 'data';

/**
 * The start screen of the home trainer: what to ride (a free ride or a workout), how to
 * ride it (with grandma or on the data screen, and on which route), the sensors, and one
 * Start button. Over the grandma ride it reads like a game's title screen.
 */
@Component({
  selector: 'app-ride-setup',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    IconComponent,
    RideChartComponent,
    RoutePickerComponent,
    CareerCardComponent,
  ],
  templateUrl: './ride-setup.component.html',
  styleUrl: './ride-setup.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideSetupComponent {
  @Input({ required: true }) state!: ActiveSessionState;
  @Input() view: RideView = 'game';
  @Input() mapId: MapId = 'polder';
  @Input() ftp: number | null = null;
  /** Number of paired sensors sending data. */
  @Input() connectedSensors = 0;
  /** The ride world is still being built: Start waits for it. */
  @Input() loading = false;
  @Output() viewChange = new EventEmitter<RideView>();
  @Output() mapIdChange = new EventEmitter<MapId>();
  @Output() freeRide = new EventEmitter<void>();
  @Output() start = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() openDevices = new EventEmitter<void>();

  readonly routes: RouteSummary[] = ROUTE_MAPS.map(summarize);
  /** The rider's career with grandma, as it stands when the start screen opens. */
  readonly career = localCareerStore(loadCookieTotal()).load();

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
