import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';
import {
  BlockSummary,
  SaveStatus,
  SessionSummary,
} from '../../../../services/workout-execution.service';
import { HistoryService } from '../../../../services/history.service';
import { FitExportService } from '../../../../services/fit-export.service';
import { StravaUploadService } from '../../../../services/strava-upload.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { formatTimeHMS, formatDuration } from '../../../shared/format/format.utils';
import type { RideOutcome } from '../grandma-game/ride-progress';
import type { RideHighlights } from '../grandma-game/ride-highlights';
import { GameRecapComponent } from '../grandma-game/ui/game-recap/game-recap.component';
import { SignedPipe } from '../../../shared/format/signed.pipe';
import { percentSign } from '../../../../utils/percent.util';

/** From this share of the planned time, the workout counts as done. */
const FINISHED_SHARE = 0.9;

@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [
    SignedPipe,
    CommonModule,
    CdkTrapFocus,
    RouterLink,
    TranslatePipe,
    IconComponent,
    GameRecapComponent,
  ],
  templateUrl: './session-summary.component.html',
  styleUrl: './session-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSummaryComponent {
  readonly percent = percentSign();
  @Input() summary!: SessionSummary;
  @Input() saveStatus: SaveStatus = 'idle';
  /** Length of the workout as planned; 0 for a free ride or an open-ended workout. */
  @Input() plannedSeconds = 0;
  /** The ride with grandma, when the workout was ridden in the game. */
  @Input() gameRecap: RideOutcome | null = null;
  @Input() gameHighlights: RideHighlights | null = null;
  /** The country the ride started in, as a picture over the title. */
  @Input() picture = '';
  @Output() closed = new EventEmitter<void>();
  /** Leave with the ride still to be saved: it waits on the home-trainer page. */
  @Output() later = new EventEmitter<void>();
  /** Give up what could not be saved (asked first by the page). */
  @Output() giveUp = new EventEmitter<void>();
  @Output() retrySave = new EventEmitter<void>();
  private fitExport = inject(FitExportService);
  private translate = inject(TranslateService);
  private stravaUpload = inject(StravaUploadService);
  /** Where this ride stands on Strava (idle when Strava is not linked). */
  readonly stravaStatus$ = this.stravaUpload.status$;

  /** Once saved, the history service has the new session selected: its page is one tap away. */
  readonly savedRideLink$ = inject(HistoryService).selectedSession$.pipe(
    map((s) => (s ? ['/history', s.id] : null)),
  );

  get unsaved(): boolean {
    return this.saveStatus === 'error' || this.saveStatus === 'partial';
  }

  /** Ended well before the last block: the verdict says so instead of praising the targets. */
  get endedEarly(): boolean {
    return this.summary.totalDuration < this.plannedSeconds * FINISHED_SHARE;
  }

  get kickerKey(): string {
    if (this.plannedSeconds === 0) return 'SESSION_SUMMARY.RIDE_COMPLETE';
    return this.endedEarly ? 'SESSION_SUMMARY.ENDED_EARLY' : 'SESSION_SUMMARY.WORKOUT_COMPLETE';
  }

  readonly formatSpan = formatDuration;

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

  /** Within 5 % of the target is on it; under counts as a miss, over is only worth noting. */
  deltaLevel(block: BlockSummary): 'on' | 'over' | 'under' {
    const delta = this.getDelta(block);
    if (Math.abs(delta) <= 5) return 'on';
    return delta > 0 ? 'over' : 'under';
  }

  /** One sentence on how the ride matched its targets, weighted by block duration. */
  get verdictKey(): string {
    if (this.endedEarly) return 'SESSION_SUMMARY.VERDICT_EARLY';
    const targeted = this.summary.blockSummaries.filter((b) => b.targetPower > 0);
    const planned = targeted.reduce((t, b) => t + b.targetPower * b.durationSeconds, 0);
    if (planned === 0) return 'SESSION_SUMMARY.VERDICT_FREE';
    const done = targeted.reduce((t, b) => t + b.actualPower * b.durationSeconds, 0);
    const ratio = done / planned;
    if (ratio < 0.95) return 'SESSION_SUMMARY.VERDICT_UNDER';
    return ratio > 1.05 ? 'SESSION_SUMMARY.VERDICT_OVER' : 'SESSION_SUMMARY.VERDICT_ON';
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
