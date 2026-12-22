import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { HistoryService, SavedSession } from '../../../../services/history.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { AnalysisSectionId } from '../analysis-sections';
import { buildInsights, Insight, InsightIcon } from '../analysis/insights';
import { compareWithUsual } from '../analysis/usual';
import { SessionAnalysisStore } from '../session-analysis.store';
import { SessionZonesStore } from '../session-zones.store';

const INSIGHT_ICONS: Record<InsightIcon, UiIconName> = {
  intensity: 'bar-chart',
  zone: 'clock',
  heart: 'heart',
  mountain: 'mountain',
  bolt: 'bolt',
};

/**
 * "How it went", before any chart: the session against the athlete's usual one, then the
 * plain-language findings, each opening the section that explains it.
 */
@Component({
  selector: 'app-session-findings',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './session-findings.component.html',
  styleUrl: './session-findings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionFindingsComponent {
  private readonly store = inject(SessionAnalysisStore);
  private readonly zones = inject(SessionZonesStore);

  readonly session = input.required<SavedSession>();
  /** The viewer's own session: the usual values come from their own history. */
  readonly own = input(true);
  readonly ftp = input<number | null>(null);
  /** The file is still being read: hold the place of the findings. */
  readonly loading = input(false);

  readonly sectionRequested = output<AnalysisSectionId>();

  protected readonly insightIcons = INSIGHT_ICONS;

  /** The recent sessions, whatever the filters of the activity list. */
  private readonly recent = toSignal(inject(HistoryService).sessions$, { initialValue: [] });
  private readonly intensity = toSignal(this.zones.intensity$, { initialValue: null });
  private readonly distribution = toSignal(this.zones.distribution$, { initialValue: [] });
  private readonly efforts = toSignal(this.store.bestEfforts$, { initialValue: [] });
  private readonly decoupling = toSignal(this.store.decoupling$, { initialValue: null });
  private readonly climbs = toSignal(this.store.climbs$, { initialValue: [] });
  private readonly overview = toSignal(this.store.overview$, { initialValue: null });

  readonly usual = computed(() =>
    this.own() ? compareWithUsual(this.session(), this.recent()) : null,
  );

  readonly insights = computed<Insight[]>(() =>
    buildInsights({
      intensity: this.intensity(),
      zones: this.distribution(),
      decoupling: this.decoupling(),
      climbs: this.climbs(),
      overview: this.overview(),
      efforts: this.efforts(),
      ftp: this.ftp(),
    }),
  );
}
