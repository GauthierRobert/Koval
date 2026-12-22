import { ChangeDetectionStrategy, Component, HostListener, inject, Input } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ResistanceMode } from '../../../../models/bluetooth-types.model';
import { BluetoothService } from '../../../../services/bluetooth.service';
import {
  ActiveSessionState,
  WorkoutExecutionService,
} from '../../../../services/workout-execution.service';
import { MAX_GRADE, MIN_GRADE } from '../../../../services/erg-driver';
import { MAX_INTENSITY, MIN_INTENSITY } from '../../../../services/workout-recording';
import { ModalStackService } from '../../../shared/modal-shell/modal-stack.service';
import { rideShortcutFor } from './ride-shortcuts';
import { PercentTextPipe } from '../../../../utils/percent.pipe';

/** Slope step of the SIM buttons and shortcuts, in %. */
const GRADE_STEP = 0.5;

/**
 * In-ride adjustments: intensity (±1/±5 % of the planned targets), extend or go back a block,
 * and the trainer resistance mode (ERG target power or SIM slope). Keyboard shortcuts are listed
 * in each button's `aria-keyshortcuts`/tooltip.
 */
@Component({
  selector: 'app-ride-controls',
  standalone: true,
  imports: [PercentTextPipe, AsyncPipe, DecimalPipe, TranslatePipe],
  templateUrl: './ride-controls.component.html',
  styleUrl: './ride-controls.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideControlsComponent {
  private readonly execution = inject(WorkoutExecutionService);
  private readonly bluetooth = inject(BluetoothService);
  private readonly modals = inject(ModalStackService);

  @Input({ required: true }) state!: ActiveSessionState;

  readonly erg$ = this.bluetooth.ergState$;
  readonly minIntensity = MIN_INTENSITY;
  readonly maxIntensity = MAX_INTENSITY;
  readonly minGrade = MIN_GRADE;
  readonly maxGrade = MAX_GRADE;

  adjustIntensity(delta: number): void {
    this.execution.adjustIntensity(delta);
  }

  resetIntensity(): void {
    this.execution.resetIntensity();
  }

  extendBlock(): void {
    this.execution.extendBlock(60);
  }

  previousBlock(): void {
    this.execution.previousBlock();
  }

  setMode(mode: ResistanceMode): void {
    this.bluetooth.setResistanceMode(mode);
  }

  adjustGrade(direction: 1 | -1): void {
    const erg = this.bluetooth.currentErgState;
    if (erg.mode !== 'sim') return;
    this.bluetooth.setGrade(erg.gradePercent + direction * GRADE_STEP);
  }

  isTimedBlock(state: ActiveSessionState): boolean {
    return (state.flatBlocks[state.currentBlockIndex]?.durationSeconds ?? 0) > 0;
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    // Under a dialog (end ride, sensors) the keys belong to the dialog.
    if (!this.state?.isActive || this.modals.openCount > 0) return;
    const shortcut = rideShortcutFor(event);
    if (!shortcut) return;
    event.preventDefault();
    switch (shortcut.action) {
      case 'intensity':
        this.adjustIntensity(shortcut.delta);
        break;
      case 'grade':
        this.adjustGrade(shortcut.delta > 0 ? 1 : -1);
        break;
      case 'extend':
        this.extendBlock();
        break;
      case 'previous':
        this.previousBlock();
        break;
    }
  }
}
