import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LiveMetrics } from '../../../../services/sensor-fusion.util';
import { isFreeRide } from '../../../../services/free-ride';
import { ActiveSessionState } from '../../../../services/workout-execution.service';
import { intensityToColor } from '../../../../services/zone-classification.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { formatTimeMS } from '../../../shared/format/format.utils';
import {
  currentTargetPercent,
  formatTarget,
  targetMatch,
  TargetMatch,
  targetUnit,
  Thresholds,
} from '../live-format';
import { RideChartComponent } from '../ride-chart/ride-chart.component';
import { RideControlBarComponent } from '../ride-control-bar/ride-control-bar.component';

/**
 * The numbers screen of a home-trainer ride: power against its target, heart rate, cadence
 * and speed, the workout profile with the power drawn over it, and the ride controls.
 */
@Component({
  selector: 'app-ride-data-view',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent, RideChartComponent, RideControlBarComponent],
  templateUrl: './ride-data-view.component.html',
  styleUrl: './ride-data-view.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideDataViewComponent {
  @Input({ required: true }) state!: ActiveSessionState;
  @Input({ required: true }) metrics!: LiveMetrics;
  @Input() thresholds: Thresholds = {};
  /** The grandma ride is offered (cycling). */
  @Input() canPlay = false;
  @Input() pipActive = false;
  @Output() showGame = new EventEmitter<void>();
  @Output() openDevices = new EventEmitter<void>();
  @Output() togglePip = new EventEmitter<void>();
  @Output() end = new EventEmitter<void>();

  get cycling(): boolean {
    return this.state.training?.sportType === 'CYCLING';
  }

  get freeRide(): boolean {
    return isFreeRide(this.state.training);
  }

  get targetPercent(): number {
    return currentTargetPercent(this.state);
  }

  get targetText(): string {
    return formatTarget(this.targetPercent, this.state.training, this.thresholds);
  }

  get unit(): string {
    const sport = this.state.training?.sportType;
    const t = this.thresholds;
    const known =
      sport === 'CYCLING'
        ? !!t.ftp
        : sport === 'RUNNING'
          ? !!t.functionalThresholdPace
          : !!t.criticalSwimSpeed;
    return targetUnit(sport, known);
  }

  /** Paused, the power says nothing about the target: no colour. */
  get match(): TargetMatch | null {
    if (this.state.isPaused) return null;
    return targetMatch(this.metrics.power, this.state.targetWatts);
  }

  /** Zone colour of the current target, for the target chip. */
  get zoneColor(): string | null {
    const p = this.targetPercent;
    const sport = this.state.training?.sportType;
    return p > 0 ? intensityToColor(p, sport === 'BRICK' || !sport ? 'CYCLING' : sport) : null;
  }

  get elapsed(): string {
    return formatTimeMS(this.state.elapsedTotalSeconds);
  }
}
