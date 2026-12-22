import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SessionAnalysisStore } from '../session-analysis.store';
import { SessionZonesStore } from '../session-zones.store';
import { ZonesPanelComponent } from '../zones-panel/zones-panel.component';
import { BestEffortsPanelComponent } from '../best-efforts-panel/best-efforts-panel.component';
import { BestEffort } from '../analysis/overview';
import { IndexRange } from '../session-chart/session-chart.component';

/** Intensity section: time in zones and best efforts. */
@Component({
  selector: 'app-overview-tab',
  standalone: true,
  imports: [ZonesPanelComponent, BestEffortsPanelComponent],
  templateUrl: './overview-tab.component.html',
  styleUrl: './overview-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewTabComponent {
  private readonly store = inject(SessionAnalysisStore);
  readonly zones = inject(SessionZonesStore);

  readonly sport = input.required<string>();
  readonly ftp = input<number | null>(null);
  readonly activeKey = input<string | null>(null);

  readonly pinned = output<{ key: string; range: IndexRange }>();
  readonly zoneSystemChange = output<string | null>();

  readonly distribution = toSignal(this.zones.distribution$, { initialValue: [] });
  readonly intensity = toSignal(this.zones.intensity$, { initialValue: null });
  readonly systems = toSignal(this.zones.systems$, { initialValue: [] });
  readonly systemsFailed = toSignal(this.zones.systemsFailed$, { initialValue: false });
  readonly systemId = toSignal(this.zones.selectedSystemId$, { initialValue: null });
  readonly filters = toSignal(this.zones.filters$, { requireSync: true });
  readonly averages = toSignal(this.zones.averages$, { initialValue: null });
  readonly efforts = toSignal(this.store.bestEfforts$, { initialValue: [] });

  pickEffort(e: BestEffort): void {
    this.pinned.emit({ key: e.key, range: { startIdx: e.startIdx, endIdx: e.endIdx } });
  }
}
