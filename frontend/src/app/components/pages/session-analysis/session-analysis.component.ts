import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnDestroy,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, EMPTY, Observable, Subject } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';
import { HistoryService, SavedSession } from '../../../services/history.service';
import { AlignmentScore } from '../../../models/alignment.model';
import { MetricsService } from '../../../services/metrics.service';
import { SelectionStats } from './fit-timeseries-chart/fit-timeseries-chart.utils';
import { SelectionStatsPanelComponent } from './selection-stats-panel/selection-stats-panel.component';
import { SessionStatsHeaderComponent } from './session-stats-header/session-stats-header.component';
import { ZoneDistributionPanelComponent } from './zone-distribution-panel/zone-distribution-panel.component';
import { BlockBreakdownTableComponent } from './block-breakdown-table/block-breakdown-table.component';
import { PowerCurveChartComponent } from './power-curve-chart/power-curve-chart.component';
import { DecouplingGaugeComponent } from './decoupling-gauge/decoupling-gauge.component';
import { CadenceDistributionPanelComponent } from './cadence-distribution-panel/cadence-distribution-panel.component';
import { QuadrantAnalysisPanelComponent } from './quadrant-analysis-panel/quadrant-analysis-panel.component';
import { ClimbsPanelComponent, DetectedClimb } from './climbs-panel/climbs-panel.component';
import { WPrimeBalanceChartComponent } from './wprime-balance-chart/wprime-balance-chart.component';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { AiFeedbackPanelComponent } from '../../shared/ai-feedback-panel/ai-feedback-panel.component';
import {
  SessionActionKind,
  SessionActionPanelComponent,
} from './session-action-panel/session-action-panel.component';
import { ZoneAveragesPanelComponent } from '../../shared/zone-averages-panel/zone-averages-panel.component';
import { SessionRouteMapComponent } from './session-route-map/session-route-map.component';
import { AnalysisTabId, AnalysisTabsComponent } from './analysis-tabs/analysis-tabs.component';
import { SessionInsightsPanelComponent } from './session-insights-panel/session-insights-panel.component';
import { SessionTimelineCardComponent } from './session-timeline-card/session-timeline-card.component';
import { BestEffort } from './session-overview.utils';
import { SessionAnalysisStore } from './session-analysis.store';

@Component({
  selector: 'app-session-analysis',
  standalone: true,
  imports: [
    CommonModule,
    TranslateModule,
    SessionStatsHeaderComponent,
    ZoneDistributionPanelComponent,
    BlockBreakdownTableComponent,
    PowerCurveChartComponent,
    DecouplingGaugeComponent,
    CadenceDistributionPanelComponent,
    QuadrantAnalysisPanelComponent,
    ClimbsPanelComponent,
    WPrimeBalanceChartComponent,
    AiFeedbackPanelComponent,
    SessionActionPanelComponent,
    ZoneAveragesPanelComponent,
    SelectionStatsPanelComponent,
    SessionRouteMapComponent,
    AnalysisTabsComponent,
    SessionInsightsPanelComponent,
    SessionTimelineCardComponent,
    ChartPanelSkeletonComponent,
  ],
  templateUrl: './session-analysis.component.html',
  styleUrl: './session-analysis.component.css',
  providers: [SessionAnalysisStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAnalysisComponent implements OnDestroy {
  private metricsService = inject(MetricsService);
  private historyService = inject(HistoryService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly store = inject(SessionAnalysisStore);

  private rpeUpdate$ = new Subject<{ id: string; rpe: number }>();

  constructor() {
    this.rpeUpdate$
      .pipe(
        debounceTime(400),
        // Swallow per-request errors so one failed save doesn't end RPE autosave.
        switchMap(({ id, rpe }) =>
          this.historyService.updateSession(id, { rpe }).pipe(catchError(() => EMPTY)),
        ),
      )
      .subscribe();
  }

  ngOnDestroy(): void {
    this.rpeUpdate$.complete();
  }

  @Input() set session(s: SavedSession | null) {
    const prev = this.store.sessionSubject.value;
    this.store.sessionSubject.next(s ?? null);
    if (prev?.id !== s?.id) {
      this.store.selectedZoneSystemId$.next(null);
      this.highlightRange = null;
      this.activeEffortKey = null;
    }
    if (s?.sportType === 'SWIMMING') {
      this.blockView = 'planned';
    }
  }

  /** Sessions linked together (same groupId). Includes the current one. */
  @Input() linkedSessions: SavedSession[] = [];

  /** When set, a coach is viewing this athlete's session — enables coach-side alignment rating. */
  @Input() coachAthleteId: string | null = null;

  /** Pending action surfaced as the colored dot in the list, resolved inline below the header. */
  @Input() pendingAction: SessionActionKind | null = null;

  @Output() navTo = new EventEmitter<string>();
  @Output() linkClicked = new EventEmitter<SavedSession>();
  @Output() downloadClicked = new EventEmitter<SavedSession>();
  @Output() compareClicked = new EventEmitter<SavedSession>();

  blockView: 'planned' | 'interpolated' = 'interpolated';

  /** Shared cursor index between the chart and the route map (bidirectional hover sync). */
  syncHoverIdx: number | null = null;

  /** Live stats for the chart's drag-to-select range, shown in its own panel below the chart. */
  selectionStats: SelectionStats | null = null;

  /** Range pinned on the chart from a best-effort card or a climb (new object = re-apply). */
  highlightRange: { startIdx: number; endIdx: number } | null = null;
  activeEffortKey: string | null = null;

  /** Stable empty set for the `?? ` fallback before zoneFilters$ emits. */
  readonly emptyFilters = new Set<string>();

  // ── Deep-dive tabs ───────────────────────────────────────────────────

  private selectedTab$ = new BehaviorSubject<AnalysisTabId>('overview');

  /** The selected tab, falling back to the first available one when it doesn't apply here. */
  activeTab$: Observable<AnalysisTabId | null> = combineLatest([
    this.store.tabs$,
    this.selectedTab$,
  ]).pipe(
    map(([tabs, selected]) =>
      tabs.some((t) => t.id === selected) ? selected : (tabs[0]?.id ?? null),
    ),
  );

  selectTab(id: AnalysisTabId): void {
    this.selectedTab$.next(id);
  }

  /** A takeaway card asks for the section that explains it. */
  onTabRequested(id: AnalysisTabId): void {
    if (id === 'overview') {
      this.scrollTo('#zone-distribution');
      return;
    }
    this.selectTab(id);
    this.scrollTo('app-analysis-tabs');
  }

  onEffortSelected(effort: BestEffort): void {
    this.activeEffortKey = effort.key;
    this.highlightOnChart(effort.startIdx, effort.endIdx);
  }

  onClimbSelected(climb: DetectedClimb): void {
    this.activeEffortKey = null;
    this.highlightOnChart(climb.startIdx, climb.endIdx);
  }

  onSelectionStats(stats: SelectionStats | null): void {
    this.selectionStats = stats;
    if (!stats) this.activeEffortKey = null;
  }

  private highlightOnChart(startIdx: number, endIdx: number): void {
    this.highlightRange = { startIdx, endIdx };
    this.scrollTo('.chart-section');
  }

  private scrollTo(selector: string): void {
    this.host.nativeElement
      .querySelector(selector)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ── Helpers ──────────────────────────────────────────────────────────

  onZoneSystemChange(id: string | null): void {
    this.store.selectedZoneSystemId$.next(id || null);
  }

  getTss(session: SavedSession, ftp: number | null): number | null {
    if (session.tss != null && session.tss > 0) return Math.round(session.tss);
    if (session.rpe != null && session.rpe > 0) {
      return Math.round(this.metricsService.computeTssFromRpe(session.totalDuration, session.rpe));
    }
    if (!ftp) return null;
    return Math.round(this.metricsService.computeTss(session.totalDuration, session.avgPower, ftp));
  }

  selectRpe(session: SavedSession, val: number) {
    const wasRpeBased = session.tss == null || session.tssFromRpe === true;
    const updated: SavedSession = { ...session, rpe: val };
    if (wasRpeBased) {
      updated.tss = Math.round(this.metricsService.computeTssFromRpe(session.totalDuration, val));
      updated.tssFromRpe = true;
    }
    this.store.sessionSubject.next(updated);
    this.rpeUpdate$.next({ id: session.id, rpe: val });
  }

  /** Reflect a newly-set alignment rating locally and propagate to history-driven lists/badges. */
  onAlignmentChanged(session: SavedSession, alignment: AlignmentScore): void {
    this.store.sessionSubject.next({ ...session, alignmentScore: alignment });
    this.historyService.applyAlignment(session.id, alignment);
  }

  getIF(session: SavedSession, ftp: number | null): number | null {
    if (session.intensityFactor != null) return session.intensityFactor;
    if (!ftp) return null;
    return this.metricsService.computeIF(session.avgPower, ftp);
  }
}
