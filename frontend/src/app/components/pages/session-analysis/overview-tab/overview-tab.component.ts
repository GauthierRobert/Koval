import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionAnalysisStore } from '../session-analysis.store';
import { SessionZonesStore } from '../session-zones.store';
import { ZonesPanelComponent } from '../zones-panel/zones-panel.component';
import { BestEffortsPanelComponent } from '../best-efforts-panel/best-efforts-panel.component';
import { BestEffort } from '../analysis/overview';
import { buildInsights, Insight } from '../analysis/insights';
import { AnalysisSectionId } from '../analysis-sections';
import { IndexRange } from '../session-chart/session-chart.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { InsightIcon } from '../analysis/insights';

const INSIGHT_ICONS: Record<InsightIcon, UiIconName> = {
  intensity: 'bar-chart',
  zone: 'clock',
  heart: 'heart',
  mountain: 'mountain',
  bolt: 'bolt',
};

/**
 * Overview section: what stands out (plain-language findings, each opening the section that
 * explains it), time in zones and best efforts.
 */
@Component({
  selector: 'app-overview-tab',
  standalone: true,
  imports: [IconComponent, TranslatePipe, ZonesPanelComponent, BestEffortsPanelComponent],
  templateUrl: './overview-tab.component.html',
  styleUrl: './overview-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewTabComponent {
  private readonly store = inject(SessionAnalysisStore);
  readonly zones = inject(SessionZonesStore);

  protected readonly insightIcons = INSIGHT_ICONS;
  readonly sport = input.required<string>();
  readonly ftp = input<number | null>(null);
  readonly activeKey = input<string | null>(null);

  readonly pinned = output<{ key: string; range: IndexRange }>();
  readonly sectionRequested = output<AnalysisSectionId>();
  readonly zoneSystemChange = output<string | null>();

  readonly distribution = toSignal(this.zones.distribution$, { initialValue: [] });
  readonly intensity = toSignal(this.zones.intensity$, { initialValue: null });
  readonly systems = toSignal(this.zones.systems$, { initialValue: [] });
  readonly systemId = toSignal(this.zones.selectedSystemId$, { initialValue: null });
  readonly filters = toSignal(this.zones.filters$, { requireSync: true });
  readonly averages = toSignal(this.zones.averages$, { initialValue: null });
  readonly efforts = toSignal(this.store.bestEfforts$, { initialValue: [] });
  private readonly decoupling = toSignal(this.store.decoupling$, { initialValue: null });
  private readonly climbs = toSignal(this.store.climbs$, { initialValue: [] });
  private readonly overview = toSignal(this.store.overview$, { initialValue: null });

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

  pickEffort(e: BestEffort): void {
    this.pinned.emit({ key: e.key, range: { startIdx: e.startIdx, endIdx: e.endIdx } });
  }

  /** Findings about the distribution point at the zones panel right below. */
  openInsight(i: Insight): void {
    if (i.section === 'overview') {
      document
        .getElementById('zones-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    this.sectionRequested.emit(i.section);
  }
}
