import { RouterLink } from '@angular/router';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { SavedSession, sessionDistanceMeters } from '../../../../services/history.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { formatTimeHMS } from '../../../shared/format/format.utils';
import { AlignmentScore } from '../../../../models/alignment.model';
import { SessionAlignmentPanelComponent } from '../session-alignment-panel/session-alignment-panel.component';
import { uiLocale } from '../../../../utils/locale.util';
import {
  formatKm,
  formatPace,
  IntensityBand,
  intensityBand,
  LoadLevel,
  loadLevel,
  SessionOverview,
} from '../session-overview.utils';

/** A small metric in the secondary strip under the main KPIs. */
interface MetricChip {
  labelKey: string;
  value: string;
  unit?: string;
}

const SPORT_COLORS: Record<string, string> = {
  CYCLING: 'var(--success-color)',
  RUNNING: 'var(--danger-color)',
  SWIMMING: 'var(--secondary-color)',
  BRICK: 'var(--accent-color)',
};

/** Tick on the load meter: TSS mapped to 0–100% of a 0–250 scale. */
const LOAD_SCALE_MAX = 250;

/**
 * Session hero: identity (sport, title, date, sources, actions), the four headline KPIs with
 * a plain-language reading (load level, intensity band), a strip of secondary metrics and the
 * RPE picker.
 */
@Component({
  selector: 'app-session-stats-header',
  standalone: true,
  imports: [
    RouterLink,
    DecimalPipe,
    TranslateModule,
    SportIconComponent,
    SessionAlignmentPanelComponent,
  ],
  templateUrl: './session-stats-header.component.html',
  styleUrl: './session-stats-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionStatsHeaderComponent implements OnChanges {
  @Input({ required: true }) session!: SavedSession;
  @Input() tss: number | null = null;
  @Input() intensityFactor: number | null = null;
  @Input() ftp: number | null = null;
  @Input() movingTime: number | null = null;
  /** Figures derived from the FIT records (distance, climbing, work, maxima); null without FIT. */
  @Input() overview: SessionOverview | null = null;

  /** Sessions linked to the current one (same group). Includes the current session. */
  @Input() linkedSessions: SavedSession[] = [];

  /** When set, the viewer is a coach looking at this athlete's session (enables coach rating). */
  @Input() coachAthleteId: string | null = null;

  @Output() rpeChanged = new EventEmitter<number>();
  @Output() navTo = new EventEmitter<string>();
  @Output() linkClicked = new EventEmitter<void>();
  @Output() downloadClicked = new EventEmitter<void>();
  @Output() compareClicked = new EventEmitter<void>();
  @Output() alignmentChanged = new EventEmitter<AlignmentScore>();

  readonly rpeValues = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  sportColor = 'var(--accent-color)';
  dateLabel = '';
  distanceKm = '—';
  /** Average speed (cycling, km/h) or pace (run /km, swim /100m) under the distance. */
  speedLabel = '';
  load: LoadLevel | null = null;
  loadPct = 0;
  band: IntensityBand | null = null;
  chips: MetricChip[] = [];

  ngOnChanges(): void {
    const s = this.session;
    if (!s) return;
    this.sportColor = this.colorOf(s.sportType);
    this.dateLabel = new Date(s.date).toLocaleDateString(uiLocale(), {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    const meters = this.overview?.distanceMeters || sessionDistanceMeters(s);
    this.distanceKm = formatKm(meters);
    this.speedLabel = this.formatSpeed(s.avgSpeed, s.sportType);
    this.load = loadLevel(this.tss);
    this.loadPct = this.tss ? Math.min(100, (this.tss / LOAD_SCALE_MAX) * 100) : 0;
    this.band = intensityBand(this.intensityFactor);
    this.chips = this.buildChips();
  }

  colorOf(sport: string | null | undefined): string {
    return SPORT_COLORS[sport ?? ''] ?? 'var(--accent-color)';
  }

  selectRpe(val: number): void {
    this.rpeChanged.emit(val);
  }

  formatTime(seconds: number): string {
    return formatTimeHMS(seconds);
  }

  private formatSpeed(speedMs: number, sportType: string): string {
    if (!speedMs || speedMs <= 0) return '';
    if (sportType === 'CYCLING') return `${(speedMs * 3.6).toFixed(1)} km/h`;
    if (sportType === 'SWIMMING') return `${formatPace(100 / speedMs)} /100m`;
    return `${formatPace(1000 / speedMs)} /km`;
  }

  private buildChips(): MetricChip[] {
    const s = this.session;
    const o = this.overview;
    const chips: MetricChip[] = [];
    const isCycling = s.sportType === 'CYCLING';
    if (isCycling && s.avgPower > 0) {
      chips.push({
        labelKey: 'SESSION_ANALYSIS.STAT_AVG_POWER',
        value: `${s.avgPower}`,
        unit: 'W',
      });
    }
    if (isCycling && s.normalizedPower) {
      chips.push({
        labelKey: 'SESSION_ANALYSIS.STAT_NORMALIZED_POWER',
        value: `${Math.round(s.normalizedPower)}`,
        unit: 'W',
      });
    }
    if (o?.hasPower) {
      chips.push({
        labelKey: 'SESSION_ANALYSIS.STAT_MAX_POWER',
        value: `${o.maxPower}`,
        unit: 'W',
      });
    }
    if (o && o.workKj > 0) {
      chips.push({ labelKey: 'SESSION_ANALYSIS.STAT_WORK', value: `${o.workKj}`, unit: 'kJ' });
    }
    if (s.avgHR > 0) {
      chips.push({ labelKey: 'SESSION_ANALYSIS.STAT_AVG_HR', value: `${s.avgHR}`, unit: 'bpm' });
    }
    if (o?.hasHR) {
      chips.push({ labelKey: 'SESSION_ANALYSIS.STAT_MAX_HR', value: `${o.maxHR}`, unit: 'bpm' });
    }
    if (s.sportType !== 'SWIMMING' && s.avgCadence > 0) {
      chips.push({
        labelKey: 'SESSION_ANALYSIS.STAT_AVG_CADENCE',
        value: `${s.avgCadence}`,
        unit: s.sportType === 'RUNNING' ? 'spm' : 'rpm',
      });
    }
    if (o?.hasElevation && o.elevationGainMeters > 0) {
      chips.push({
        labelKey: 'SESSION_ANALYSIS.STAT_ELEVATION',
        value: `${o.elevationGainMeters}`,
        unit: 'm',
      });
    }
    if (o && o.maxSpeed > 0 && s.sportType === 'CYCLING') {
      chips.push({
        labelKey: 'SESSION_ANALYSIS.STAT_MAX_SPEED',
        value: (o.maxSpeed * 3.6).toFixed(1),
        unit: 'km/h',
      });
    }
    return chips;
  }
}
