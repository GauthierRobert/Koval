import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * The ride's own actions in the game's toolbar: the numbers in a picture-in-picture window,
 * the sensors, end the ride.
 * Laid out by the toolbar row it is projected into (the host itself takes no box).
 */
@Component({
  selector: 'app-ride-game-actions',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  template: `
    <button
      type="button"
      class="game-action icon-only"
      [attr.aria-pressed]="pipActive"
      [title]="pipLabel | translate"
      [attr.aria-label]="pipLabel | translate"
      (click)="togglePip.emit()"
    >
      <svg appIcon="external-link" width="16" height="16" aria-hidden="true"></svg>
    </button>
    <button
      type="button"
      class="game-action icon-only"
      [title]="'LIVE_SESSION.BTN_DEVICES' | translate"
      [attr.aria-label]="'LIVE_SESSION.BTN_DEVICES' | translate"
      (click)="openDevices.emit()"
    >
      <svg appIcon="bluetooth" width="16" height="16" aria-hidden="true"></svg>
    </button>
    <button
      type="button"
      class="game-action end"
      [title]="'LIVE_SESSION.STOP_WORKOUT_BTN' | translate"
      [attr.aria-label]="'LIVE_SESSION.STOP_WORKOUT_BTN' | translate"
      (click)="end.emit()"
    >
      <svg appIcon="stop" width="16" height="16" aria-hidden="true"></svg>
      <span class="game-action-label">{{ 'LIVE_SESSION.STOP_WORKOUT_BTN' | translate }}</span>
    </button>
  `,
  styleUrl: './ride-game-actions.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideGameActionsComponent {
  /** The numbers are shown in a picture-in-picture window. */
  @Input() pipActive = false;
  @Output() togglePip = new EventEmitter<void>();
  @Output() openDevices = new EventEmitter<void>();
  @Output() end = new EventEmitter<void>();

  get pipLabel(): string {
    return this.pipActive ? 'LIVE_SESSION.BTN_CLOSE_POP_OUT' : 'LIVE_SESSION.BTN_POP_OUT_METRICS';
  }
}
