import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SavedSession, sessionDistanceMeters } from '../../../../services/history.service';
import { MetricsService } from '../../../../services/metrics.service';
import { AlignmentScore } from '../../../../models/alignment.model';
import { uiLocale } from '../../../../utils/locale.util';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SessionAlignmentPanelComponent } from '../session-alignment-panel/session-alignment-panel.component';
import { formatElapsed } from '../analysis/series';
import { formatKm, intensityBand, loadLevel, SessionOverview } from '../analysis/overview';
import { heroMetrics, heroSpeed } from './hero-metrics';

import { IconComponent } from '../../../shared/icon/icon.component';

const LOAD_STEPS = ['light', 'moderate', 'hard', 'extreme'] as const;

/**
 * Session hero: identity and actions, the four headline figures with a plain-language reading
 * (load level, intensity band), the secondary metrics, and the athlete's RPE.
 */
@Component({
  selector: 'app-session-hero',
  standalone: true,
  imports: [
    IconComponent,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
    SessionAlignmentPanelComponent,
  ],
  templateUrl: './session-hero.component.html',
  styleUrl: './session-hero.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionHeroComponent {
  private readonly metrics = inject(MetricsService);

  readonly session = input.required<SavedSession>();
  readonly ftp = input<number | null>(null);
  readonly movingTime = input<number | null>(null);
  /** Figures derived from the FIT records; null without a FIT. */
  readonly overview = input<SessionOverview | null>(null);
  readonly linkedSessions = input<SavedSession[]>([]);
  readonly coachAthleteId = input<string | null>(null);

  readonly rpeChanged = output<number>();
  readonly navTo = output<string>();
  readonly linkClicked = output<void>();
  readonly downloadClicked = output<void>();
  readonly compareClicked = output<void>();
  /** Only offered to the owner (hidden in the coach's view of an athlete). */
  readonly deleteClicked = output<void>();
  readonly alignmentChanged = output<AlignmentScore>();

  readonly rpeValues = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  readonly loadSteps = LOAD_STEPS;
  readonly formatElapsed = formatElapsed;

  readonly dateLabel = computed(() =>
    new Date(this.session().date).toLocaleDateString(uiLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );

  readonly distanceKm = computed(() =>
    formatKm(this.overview()?.distanceMeters || sessionDistanceMeters(this.session())),
  );
  readonly speed = computed(() => heroSpeed(this.session().avgSpeed, this.session().sportType));

  readonly tss = computed<number | null>(() => {
    const s = this.session();
    if (s.tss != null && s.tss > 0) return Math.round(s.tss);
    if (s.rpe != null && s.rpe > 0)
      return Math.round(this.metrics.computeTssFromRpe(s.totalDuration, s.rpe));
    const ftp = this.ftp();
    return ftp
      ? Math.round(this.metrics.computeTss(s.totalDuration, s.avgPower, ftp)) || null
      : null;
  });

  readonly intensityFactor = computed<number | null>(() => {
    const s = this.session();
    if (s.intensityFactor != null) return s.intensityFactor;
    const ftp = this.ftp();
    return ftp ? this.metrics.computeIF(s.avgPower, ftp) || null : null;
  });

  readonly load = computed(() => loadLevel(this.tss()));
  readonly loadIndex = computed(() => {
    const l = this.load();
    return l ? LOAD_STEPS.indexOf(l) : -1;
  });
  readonly band = computed(() => intensityBand(this.intensityFactor()));
  readonly details = computed(() => heroMetrics(this.session(), this.overview()));
  readonly isGroup = computed(() => this.linkedSessions().length > 1);
}
