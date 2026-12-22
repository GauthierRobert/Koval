import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  Input,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { isFreeRide } from '../../../../services/free-ride';
import {
  ActiveSessionState,
  WorkoutExecutionService,
} from '../../../../services/workout-execution.service';
import { MAX_INTENSITY, MIN_INTENSITY } from '../../../../services/workout-recording';
import { IconComponent } from '../../../shared/icon/icon.component';
import { formatTimeMS } from '../../../shared/format/format.utils';
import { RideChartComponent } from '../ride-chart/ride-chart.component';
import { RideControlsComponent } from '../ride-controls/ride-controls.component';
import { PercentTextPipe } from '../../../../utils/percent.pipe';

/**
 * The one place to drive the ride, on the game screen and on the data page alike: where
 * you are in the workout (block, countdown, what's next, optional profile chart), the big
 * play/pause button, skip, intensity, and "more" (previous/extend block, ERG/SIM). The
 * keyboard shortcuts of the "more" panel work even while it is closed.
 */
@Component({
  selector: 'app-ride-control-bar',
  standalone: true,
  imports: [
    PercentTextPipe,
    TranslatePipe,
    IconComponent,
    RideChartComponent,
    RideControlsComponent,
  ],
  templateUrl: './ride-control-bar.component.html',
  styleUrl: './ride-control-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.game]': "appearance === 'game'" },
})
export class RideControlBarComponent {
  private readonly execution = inject(WorkoutExecutionService);
  private readonly host = inject(ElementRef<HTMLElement>);

  @Input({ required: true }) state!: ActiveSessionState;
  @Input() ftp: number | null = null;
  /** 'game': translucent HUD over the 3D world; 'page': glass card on the data page. */
  @Input() appearance: 'game' | 'page' = 'page';
  /** Power chart inside the bar, over the workout when there is one (the data page has its own). */
  @Input() showChart = false;

  readonly minIntensity = MIN_INTENSITY;
  readonly maxIntensity = MAX_INTENSITY;
  moreOpen = false;

  get freeRide(): boolean {
    return isFreeRide(this.state.training);
  }

  get blockLabel(): string {
    return this.state.flatBlocks[this.state.currentBlockIndex]?.label ?? '';
  }

  get nextLabel(): string {
    return this.state.flatBlocks[this.state.currentBlockIndex + 1]?.label ?? '';
  }

  /** Countdown for timed blocks, time spent for open-ended ones (and free rides). */
  get clock(): string {
    const s = this.state;
    const timed = (s.flatBlocks[s.currentBlockIndex]?.durationSeconds ?? 0) > 0;
    return formatTimeMS(
      this.freeRide
        ? s.elapsedTotalSeconds
        : timed
          ? s.remainingBlockSeconds
          : s.blockElapsedSeconds,
    );
  }

  togglePause(): void {
    this.execution.togglePause();
  }

  skip(): void {
    this.execution.skipBlock();
  }

  adjustIntensity(delta: number): void {
    this.execution.adjustIntensity(delta);
  }

  toggleMore(): void {
    this.moreOpen = !this.moreOpen;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.moreOpen && !this.host.nativeElement.contains(event.target as Node))
      this.moreOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.moreOpen = false;
  }
}
