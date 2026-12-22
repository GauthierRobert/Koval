import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BlockSummary,
  SaveStatus,
  SessionSummary,
} from '../../../../services/workout-execution.service';
import { FitExportService } from '../../../../services/fit-export.service';
import { StravaUploadService } from '../../../../services/strava-upload.service';
import { formatTimeHMS } from '../../../shared/format/format.utils';
import type { RideOutcome } from '../grandma-game/ride-progress';
import type { RideHighlights } from '../grandma-game/ride-highlights';
import { GameRecapComponent } from '../grandma-game/ui/game-recap/game-recap.component';

@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [CommonModule, TranslatePipe, GameRecapComponent],
  templateUrl: './session-summary.component.html',
  styleUrl: './session-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSummaryComponent {
  @Input() summary!: SessionSummary;
  @Input() saveStatus: SaveStatus = 'idle';
  /** The ride with grandma, when the workout was ridden in the game. */
  @Input() gameRecap: RideOutcome | null = null;
  @Input() gameHighlights: RideHighlights | null = null;
  /** The country the ride started in, as a picture over the title. */
  @Input() picture = '';
  @Output() closed = new EventEmitter<void>();
  @Output() retrySave = new EventEmitter<void>();
  private fitExport = inject(FitExportService);
  private translate = inject(TranslateService);
  private stravaUpload = inject(StravaUploadService);
  /** Where this ride stands on Strava (idle when Strava is not linked). */
  readonly stravaStatus$ = this.stravaUpload.status$;

  retryStrava(): void {
    this.stravaUpload.retry();
  }

  /** `45:10`, and `1:50:15` past the hour (never `110:15`). */
  formatTime(seconds: number): string {
    return formatTimeHMS(seconds);
  }

  getDelta(block: BlockSummary): number {
    if (!block.targetPower) return 0;
    const diff = block.actualPower - block.targetPower;
    return Math.round((diff / block.targetPower) * 100);
  }

  getSportLabel(): string {
    if (!this.summary) return this.translate.instant('SESSION_SUMMARY.STAT_AVG_POWER');
    if (this.summary.sportType === 'RUNNING' || this.summary.sportType === 'SWIMMING')
      return this.translate.instant('SESSION_SUMMARY.STAT_AVG_PACE');
    return this.translate.instant('SESSION_SUMMARY.STAT_AVG_POWER');
  }

  getSportUnit(): string {
    if (!this.summary) return 'W';
    if (this.summary.sportType === 'RUNNING') return '/km';
    if (this.summary.sportType === 'SWIMMING') return '/100m';
    return 'W';
  }

  downloadFit(): void {
    this.fitExport.exportSession(this.summary, this.summary.completedAt ?? new Date());
  }

  formatIntensity(watts: number): string {
    if (!this.summary || this.summary.sportType === 'CYCLING') return watts + 'W';
    // For run/swim, watts here is actually raw power—show as-is with unit
    return watts + this.getSportUnit();
  }
}
