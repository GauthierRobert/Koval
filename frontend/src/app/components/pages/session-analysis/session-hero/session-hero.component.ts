import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  SavedSession,
  sessionDistanceMeters,
  sessionMovingSeconds,
} from '../../../../services/history.service';
import { storedSessionLoad } from '../../../../services/training-math.util';
import { AlignmentScore } from '../../../../models/alignment.model';
import { uiLocale } from '../../../../utils/locale.util';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SessionAlignmentPanelComponent } from '../session-alignment-panel/session-alignment-panel.component';
import { formatElapsed } from '../analysis/series';
import { formatKm, intensityBand, loadLevel, SessionOverview } from '../analysis/overview';
import { heroMetrics, heroSpeed } from './hero-metrics';

import { RpeScaleComponent } from './rpe-scale.component';
import { SessionActionsComponent } from './session-actions.component';

const LOAD_STEPS = ['light', 'moderate', 'hard', 'extreme'] as const;

/**
 * Session hero: identity and actions, the four headline figures with a plain-language reading
 * (load level, intensity band), the secondary metrics, and the athlete's RPE.
 */
@Component({
  selector: 'app-session-hero',
  standalone: true,
  imports: [
    SessionActionsComponent,
    RpeScaleComponent,
    DecimalPipe,
    NgTemplateOutlet,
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
  readonly session = input.required<SavedSession>();
  readonly ftp = input<number | null>(null);
  /** Moving time read from the FIT, when it differs from the stored duration. */
  readonly movingTime = input<number | null>(null);
  /** Figures derived from the FIT records; null without a FIT. */
  readonly overview = input<SessionOverview | null>(null);
  readonly linkedSessions = input<SavedSession[]>([]);
  readonly coachAthleteId = input<string | null>(null);
  /** Phone layout: the secondary figures go in the fold, so what the session means comes sooner. */
  readonly compact = input(false);

  readonly rpeChanged = output<number>();
  readonly navTo = output<string>();
  readonly planLinkClicked = output<void>();
  readonly linkClicked = output<void>();
  readonly downloadClicked = output<void>();
  readonly compareClicked = output<void>();
  readonly deleteClicked = output<void>();
  readonly alignmentChanged = output<AlignmentScore>();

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

  /** Moving time first, as everywhere in the app; the total beside it when there were pauses. */
  readonly time = computed(() => {
    const s = this.session();
    const shown = sessionMovingSeconds(s);
    if (s.totalDuration - shown >= 5) {
      return { shown, other: { labelKey: 'ANALYSIS.HERO.TOTAL_TIME', seconds: s.totalDuration } };
    }
    const fitMoving = s.movingTime ? null : this.movingTime();
    return {
      shown,
      other: fitMoving ? { labelKey: 'ANALYSIS.HERO.MOVING', seconds: fitMoving } : null,
    };
  });

  readonly distanceKm = computed(() =>
    formatKm(this.overview()?.distanceMeters || sessionDistanceMeters(this.session())),
  );
  readonly speed = computed(() => heroSpeed(this.session().avgSpeed, this.session().sportType));

  /**
   * The backend-computed load, same precedence everywhere (power → pace → heart rate → RPE).
   * An RPE change is reflected optimistically by the parent updating `session.tss`.
   */
  private readonly storedLoad = computed(() => storedSessionLoad(this.session()));
  readonly tss = computed<number | null>(() => this.storedLoad().tss);
  readonly intensityFactor = computed<number | null>(() => this.storedLoad().intensityFactor);
  /** Shown under the TSS when it is only an estimate (heart rate, TRIMP or RPE). */
  readonly estimatedFrom = computed(() => {
    const source = this.storedLoad().source;
    return source === 'HEART_RATE' || source === 'TRIMP' || source === 'RPE' ? source : null;
  });

  readonly load = computed(() => loadLevel(this.tss()));
  readonly loadIndex = computed(() => {
    const l = this.load();
    return l ? LOAD_STEPS.indexOf(l) : -1;
  });
  readonly band = computed(() => intensityBand(this.intensityFactor()));
  readonly details = computed(() => heroMetrics(this.session(), this.overview()));
  /** The training terms this session shows, explained once in a fold under the figures. */
  readonly terms = computed(() => {
    const s = this.session();
    return [
      this.tss() != null ? 'TSS' : null,
      this.intensityFactor() ? 'IF' : null,
      s.sportType === 'CYCLING' && s.normalizedPower ? 'NP' : null,
    ].filter((t): t is string => t != null);
  });
  readonly isGroup = computed(() => this.linkedSessions().length > 1);
}
