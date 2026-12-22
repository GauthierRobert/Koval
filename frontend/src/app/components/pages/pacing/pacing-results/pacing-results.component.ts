import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  AthleteProfile,
  PacingPlanResponse,
  SegmentRange,
} from '../../../../services/pacing.service';
import { RouteMapComponent } from '../route-map/route-map.component';
import {
  activeRouteCoordinates,
  activeSegments,
  availableTabsForPlan,
} from '../pacing-page.helpers';
import { buildTerrainSections, PlanDetail } from '../pacing-terrain-sections';
import { CourseProfileComponent } from './course-profile/course-profile.component';
import { ProfileMetric } from './course-profile/course-profile.geometry';
import { PacingKpisComponent } from './pacing-kpis/pacing-kpis.component';
import { PacingPlanTableComponent } from './pacing-plan-table/pacing-plan-table.component';
import { PacingResultsHeaderComponent } from './pacing-results-header/pacing-results-header.component';
import { courseMeta, inputFacts, planTitle } from './pacing-results.facts';

/**
 * The generated plan: header and inputs, key numbers, a course profile, the route and the race plan.
 * Profile, map and plan share one focus: hovering any of them highlights the same stretch in the others.
 */
@Component({
  selector: 'app-pacing-results',
  standalone: true,
  imports: [
    TranslatePipe,
    RouteMapComponent,
    CourseProfileComponent,
    PacingKpisComponent,
    PacingPlanTableComponent,
    PacingResultsHeaderComponent,
  ],
  templateUrl: './pacing-results.component.html',
  styleUrl: './pacing-results.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingResultsComponent {
  readonly plan = input.required<PacingPlanResponse>();
  readonly discipline = input.required<string>();
  readonly profile = input.required<AthleteProfile>();
  readonly targetPowerPct = input<number | null>(null);
  readonly targetPacePct = input<number | null>(null);
  readonly fileNames = input<string[]>([]);
  readonly bikeLoops = input(1);
  readonly runLoops = input(1);
  readonly raceTitle = input<string | null>(null);

  readonly saved = input(false);
  readonly busy = input(false);

  readonly editInputs = output<void>();
  readonly newPlan = output<void>();
  readonly savePlan = output<void>();
  readonly exportCsv = output<void>();

  readonly tabs = computed(() => availableTabsForPlan(this.plan()));
  readonly activeTab = linkedSignal(() => {
    const tabs = this.tabs();
    return tabs.find((t) => t !== 'SWIM') ?? tabs[0] ?? 'BIKE';
  });
  readonly detail = signal<PlanDetail>('normal');
  readonly bikeMetric = signal<'power' | 'speed'>('power');
  readonly hoverIndex = signal<number | null>(null);
  readonly hoverSection = signal<number | null>(null);

  readonly metric = computed<ProfileMetric>(() =>
    this.activeTab() === 'RUN' ? 'pace' : this.bikeMetric(),
  );
  readonly segments = computed(() => activeSegments(this.plan(), this.activeTab()));
  readonly routeCoordinates = computed(() => activeRouteCoordinates(this.plan(), this.activeTab()));
  readonly sections = computed(() =>
    buildTerrainSections(
      this.segments(),
      this.activeTab() === 'RUN' ? 'RUN' : 'BIKE',
      this.detail(),
    ),
  );

  /** CSS class per segment so the map paints each stretch in its section's terrain colour. */
  readonly segmentClasses = computed(() => {
    const classes: string[] = new Array(this.segments().length);
    for (const s of this.sections()) {
      for (let i = s.segmentStart; i <= s.segmentEnd; i++) classes[i] = `terrain-${s.kind}`;
    }
    return classes;
  });

  readonly highlightedRange = computed<SegmentRange | null>(() => {
    const row = this.hoverSection();
    const section = row != null ? this.sections()[row] : undefined;
    if (section) return { start: section.segmentStart, end: section.segmentEnd };
    const i = this.hoverIndex();
    return i != null ? { start: i, end: i } : null;
  });

  readonly title = computed(() => planTitle(this.raceTitle(), this.fileNames()));
  readonly meta = computed(() =>
    courseMeta(
      this.segments(),
      this.activeTab(),
      this.bikeLoops(),
      this.runLoops(),
      this.fileNames(),
      this.title(),
    ),
  );
  readonly facts = computed(() =>
    inputFacts(
      this.discipline(),
      this.profile(),
      this.plan(),
      this.targetPowerPct(),
      this.targetPacePct(),
    ),
  );

  /** Printable view: the browser print dialog, styled by the components' print rules. */
  printPlan(): void {
    this.clearFocus();
    window.print();
  }

  selectTab(tab: string): void {
    this.activeTab.set(tab);
    this.clearFocus();
  }

  setDetail(detail: PlanDetail): void {
    this.detail.set(detail);
    this.clearFocus();
  }

  onHoverIndex(index: number | null): void {
    this.hoverSection.set(null);
    this.hoverIndex.set(index);
  }

  onHoverSection(index: number | null): void {
    this.hoverIndex.set(null);
    this.hoverSection.set(index);
  }

  private clearFocus(): void {
    this.hoverIndex.set(null);
    this.hoverSection.set(null);
  }
}
