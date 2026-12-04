import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ZoneDistEntry } from '../zone-distribution-panel/zone-distribution-panel.component';
import { DecouplingResult } from '../decoupling-gauge/decoupling-gauge.component';
import { DetectedClimb } from '../climbs-panel/climbs-panel.component';
import { AnalysisTabId } from '../analysis-tabs/analysis-tabs.component';
import {
  BestEffort,
  formatClock,
  formatPace,
  IntensityProfile,
  SessionOverview,
} from '../session-overview.utils';

type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'info';

/** One "key takeaway" card: an icon, a headline, a supporting line and the tab that explains it. */
export interface SessionInsight {
  id: string;
  icon: 'intensity' | 'zone' | 'heart' | 'mountain' | 'bolt';
  tone: Tone;
  titleKey: string;
  titleParams?: Record<string, string | number>;
  detailKey: string;
  detailParams?: Record<string, string | number>;
  tab: AnalysisTabId;
}

/**
 * Overview headline: plain-language takeaways (each opens the tab that explains it) and the
 * session's best efforts — clicking an effort highlights and zooms it on the time-series chart.
 */
@Component({
  selector: 'app-session-insights-panel',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './session-insights-panel.component.html',
  styleUrl: './session-insights-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionInsightsPanelComponent implements OnChanges {
  @Input({ required: true }) sportType = '';
  @Input() overview: SessionOverview | null = null;
  @Input() bestEfforts: BestEffort[] = [];
  @Input() intensity: IntensityProfile | null = null;
  @Input() zones: ZoneDistEntry[] = [];
  @Input() decoupling: DecouplingResult | null = null;
  @Input() climbs: DetectedClimb[] | null = null;
  @Input() ftp: number | null = null;
  /** Key of the effort currently pinned on the chart, to mark its card active. */
  @Input() activeEffortKey: string | null = null;

  @Output() effortSelected = new EventEmitter<BestEffort>();
  @Output() tabRequested = new EventEmitter<AnalysisTabId>();

  insights: SessionInsight[] = [];
  /** Best effort relative to the strongest one, 0–100, for the mini bar under each value. */
  effortBars: number[] = [];

  ngOnChanges(): void {
    this.insights = this.buildInsights();
    const isPower = this.bestEfforts[0]?.kind === 'power';
    const ref = isPower
      ? Math.max(...this.bestEfforts.map((e) => e.value), 1)
      : Math.min(...this.bestEfforts.map((e) => e.paceSecPerKm ?? Infinity));
    this.effortBars = this.bestEfforts.map((e) =>
      isPower
        ? Math.round((e.value / ref) * 100)
        : Math.round((ref / (e.paceSecPerKm ?? ref)) * 100),
    );
  }

  effortValue(e: BestEffort): string {
    return e.kind === 'power' ? String(e.value) : formatPace(e.paceSecPerKm ?? 0);
  }

  effortUnit(e: BestEffort): string {
    return e.kind === 'power' ? 'W' : '/km';
  }

  /** Secondary line: % of FTP for power, total time for pace efforts. */
  effortSub(e: BestEffort): string {
    if (e.kind === 'pace') return formatClock(e.value);
    return this.ftp ? `${Math.round((e.value / this.ftp) * 100)}% FTP` : '';
  }

  private buildInsights(): SessionInsight[] {
    const out: SessionInsight[] = [];

    if (this.intensity) {
      const { lowPct, moderatePct, highPct, model } = this.intensity;
      out.push({
        id: 'intensity',
        icon: 'intensity',
        tone: model === 'endurance' ? 'success' : model === 'high' ? 'danger' : 'accent',
        titleKey: `SESSION_ANALYSIS.INSIGHT_MODEL_${model.toUpperCase()}`,
        detailKey: 'SESSION_ANALYSIS.INSIGHT_MODEL_DETAIL',
        detailParams: { low: lowPct, moderate: moderatePct, high: highPct },
        tab: 'overview',
      });
    }

    const dominant = this.zones.reduce<ZoneDistEntry | null>(
      (best, z) => (!best || z.seconds > best.seconds ? z : best),
      null,
    );
    if (dominant && dominant.seconds > 0) {
      out.push({
        id: 'zone',
        icon: 'zone',
        tone: 'info',
        titleKey: 'SESSION_ANALYSIS.INSIGHT_ZONE_TITLE',
        titleParams: { zone: dominant.label },
        detailKey: 'SESSION_ANALYSIS.INSIGHT_ZONE_DETAIL',
        detailParams: {
          pct: dominant.percentage,
          desc: dominant.description || dominant.label,
        },
        tab: 'overview',
      });
    }

    if (this.decoupling) {
      const d = this.decoupling;
      out.push({
        id: 'decoupling',
        icon: 'heart',
        tone: d.level === 'good' ? 'success' : d.level === 'moderate' ? 'warning' : 'danger',
        titleKey: `SESSION_ANALYSIS.INSIGHT_DECOUPLING_${d.level.toUpperCase()}`,
        detailKey: 'SESSION_ANALYSIS.INSIGHT_DECOUPLING_DETAIL',
        detailParams: { pct: (d.decouplingPct >= 0 ? '+' : '') + d.decouplingPct },
        tab: 'endurance',
      });
    }

    const climbs = this.climbs ?? [];
    if (climbs.length > 0) {
      const hardest = climbs.reduce((a, c) => (c.elevationGain > a.elevationGain ? c : a));
      out.push({
        id: 'climbs',
        icon: 'mountain',
        tone: 'warning',
        titleKey:
          climbs.length === 1
            ? 'SESSION_ANALYSIS.INSIGHT_CLIMBS_ONE'
            : 'SESSION_ANALYSIS.INSIGHT_CLIMBS_MANY',
        titleParams: { count: climbs.length },
        detailKey: 'SESSION_ANALYSIS.INSIGHT_CLIMBS_DETAIL',
        detailParams: { gain: hardest.elevationGain, grade: hardest.avgGrade.toFixed(1) },
        tab: 'terrain',
      });
    } else if (this.overview && this.overview.elevationGainMeters >= 50) {
      out.push({
        id: 'elevation',
        icon: 'mountain',
        tone: 'warning',
        titleKey: 'SESSION_ANALYSIS.INSIGHT_ELEVATION_TITLE',
        titleParams: { gain: this.overview.elevationGainMeters },
        detailKey: 'SESSION_ANALYSIS.INSIGHT_ELEVATION_DETAIL',
        tab: 'terrain',
      });
    }

    const peak = this.bestEfforts.find((e) => e.key === '20MIN') ?? this.bestEfforts.at(-1);
    if (peak && peak.kind === 'power' && this.ftp && out.length < 4) {
      out.push({
        id: 'peak',
        icon: 'bolt',
        tone: 'accent',
        titleKey: 'SESSION_ANALYSIS.INSIGHT_PEAK_TITLE',
        titleParams: { window: peak.label, watts: peak.value },
        detailKey: 'SESSION_ANALYSIS.INSIGHT_PEAK_DETAIL',
        detailParams: { pct: Math.round((peak.value / this.ftp) * 100) },
        tab: 'power',
      });
    }

    return out.slice(0, 4);
  }
}
