import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import type { CameraMode } from '../../scene/camera-modes';
import type { QualityLevel, QualityPreference } from '../../scene/quality';

/** Compact toolbar: camera, sound, graphics quality, route, immersive mode, close. */
@Component({
  selector: 'app-game-menu',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './game-menu.component.html',
  styleUrl: './game-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameMenuComponent {
  @Input() camera: CameraMode = 'chase';
  @Input() muted = false;
  @Input() quality: QualityPreference = 'auto';
  @Input() activeQuality: QualityLevel | null = null;
  @Input() immersive = false;
  @Input() show3d = true;
  @Output() cycleCamera = new EventEmitter<void>();
  @Output() toggleSound = new EventEmitter<void>();
  @Output() qualityChange = new EventEmitter<QualityPreference>();
  @Output() changeRoute = new EventEmitter<void>();
  @Output() toggleImmersive = new EventEmitter<void>();
  @Output() closeGame = new EventEmitter<void>();

  readonly qualities: QualityPreference[] = ['auto', 'low', 'medium', 'high'];

  onQuality(event: Event): void {
    this.qualityChange.emit((event.target as HTMLSelectElement).value as QualityPreference);
  }
}
