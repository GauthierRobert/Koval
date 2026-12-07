import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import type { CameraMode } from '../../scene/camera-modes';
import type { QualityLevel, QualityPreference } from '../../scene/quality';

/**
 * Game toolbar: camera, graphics quality, sound, browser full screen, then whatever the
 * host projects (the ride actions: data view, end ride).
 */
@Component({
  selector: 'app-game-menu',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './game-menu.component.html',
  styleUrl: './game-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameMenuComponent {
  @Input() camera: CameraMode = 'chase';
  @Input() muted = false;
  @Input() quality: QualityPreference = 'auto';
  @Input() activeQuality: QualityLevel | null = null;
  @Input() fullscreen = false;
  @Input() show3d = true;
  @Output() cycleCamera = new EventEmitter<void>();
  @Output() toggleSound = new EventEmitter<void>();
  @Output() qualityChange = new EventEmitter<QualityPreference>();
  @Output() toggleFullscreen = new EventEmitter<void>();

  readonly qualities: QualityPreference[] = ['auto', 'low', 'medium', 'high'];

  onQuality(event: Event): void {
    this.qualityChange.emit((event.target as HTMLSelectElement).value as QualityPreference);
  }
}
