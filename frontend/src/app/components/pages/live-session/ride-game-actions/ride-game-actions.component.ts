import { ChangeDetectionStrategy, Component, EventEmitter, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * The ride's own actions in the game's toolbar: the data screen, the sensors, end the ride.
 * Laid out by the toolbar row it is projected into (the host itself takes no box).
 */
@Component({
  selector: 'app-ride-game-actions',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  template: `
    <button
      type="button"
      class="game-action"
      [title]="'LIVE_SESSION.VIEW_DATA' | translate"
      [attr.aria-label]="'LIVE_SESSION.VIEW_DATA' | translate"
      (click)="showData.emit()"
    >
      <svg appIcon="bar-chart" width="16" height="16" aria-hidden="true"></svg>
      <span class="game-action-label">{{ 'LIVE_SESSION.VIEW_DATA' | translate }}</span>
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
  @Output() showData = new EventEmitter<void>();
  @Output() openDevices = new EventEmitter<void>();
  @Output() end = new EventEmitter<void>();
}
