import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  Input,
  Output,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { EMPTY, Subject } from 'rxjs';
import { catchError, debounceTime, switchMap, tap } from 'rxjs/operators';
import {
  HistoryService,
  SavedSession,
  sessionMovingSeconds,
} from '../../../services/history.service';
import { MetricsService } from '../../../services/metrics.service';
import { ResponsiveService } from '../../../services/responsive.service';
import { AlignmentScore } from '../../../models/alignment.model';
import { AiFeedbackPanelComponent } from '../../shared/ai-feedback-panel/ai-feedback-panel.component';
import { ChartPanelSkeletonComponent } from '../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { SessionAnalysisStore } from './session-analysis.store';
import { SessionZonesStore } from './session-zones.store';
import {
  ALL_SECTIONS,
  AnalysisSectionId,
  analysisSections,
  OPEN_ON_PHONE,
  readOpenSections,
  saveOpenSections,
  sectionElementId,
} from './analysis-sections';
import { SectionHeadingComponent } from './section-heading.component';
import { SessionHeroComponent } from './session-hero/session-hero.component';
import {
  SessionActionKind,
  SessionActionPanelComponent,
} from './session-action-panel/session-action-panel.component';
import { SessionFindingsComponent } from './session-findings/session-findings.component';
import { SessionTimelineCardComponent } from './session-timeline-card/session-timeline-card.component';
import { SessionRouteMapComponent } from './session-route-map/session-route-map.component';
import { OverviewTabComponent } from './overview-tab/overview-tab.component';
import { IntervalsPanelComponent } from './intervals-panel/intervals-panel.component';
import { PowerTabComponent } from './power-tab/power-tab.component';
import { EnduranceTabComponent } from './endurance-tab/endurance-tab.component';
import { ClimbsPanelComponent } from './climbs-panel/climbs-panel.component';
import { IndexRange } from './session-chart/session-chart.component';
import { elementWidth } from './analysis/use-width';

/** From this page width the route map sits beside the timeline and sections. */
const SIDE_MAP_MIN_WIDTH = 1100;

/**
 * Session analysis page: hero summary, how it went, the timeline, then the deep-dive sections stacked one
 * under the other — only the ones this session has data for. The timeline's primary lane
 * (power, else speed / pace) stays pinned at the top while the page scrolls; on wide layouts the
 * route map stays beside it. Anything picked in a section (an effort, a lap, a climb) is
 * highlighted on the pinned timeline.
 */
@Component({
  selector: 'app-session-analysis',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    SectionHeadingComponent,
    SessionHeroComponent,
    SessionActionPanelComponent,
    SessionFindingsComponent,
    SessionTimelineCardComponent,
    SessionRouteMapComponent,
    OverviewTabComponent,
    IntervalsPanelComponent,
    PowerTabComponent,
    EnduranceTabComponent,
    ClimbsPanelComponent,
    AiFeedbackPanelComponent,
    ChartPanelSkeletonComponent,
  ],
  templateUrl: './session-analysis.component.html',
  styleUrls: ['./metric-colors.css', './session-analysis.component.css'],
  providers: [SessionAnalysisStore, SessionZonesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAnalysisComponent {
  readonly store = inject(SessionAnalysisStore);
  readonly zones = inject(SessionZonesStore);
  private readonly metrics = inject(MetricsService);
  private readonly history = inject(HistoryService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @Input() set session(s: SavedSession | null) {
    const prev = this.store.sessionSubject.value;
    this.store.sessionSubject.next(s ?? null);
    if (prev?.id !== s?.id) {
      this.zones.reset();
      this.highlight.set(null);
      this.activeKey.set(null);
      this.hasSelection.set(false);
    }
  }

  /** Sessions linked together (same groupId), the current one included. */
  @Input() linkedSessions: SavedSession[] = [];
  /** Set when a coach views an athlete's session — enables the coach-side alignment rating. */
  @Input() coachAthleteId: string | null = null;
  /** Pending action (plan link / race day) resolved inline under the hero. */
  @Input() pendingAction: SessionActionKind | null = null;

  @Output() navTo = new EventEmitter<string>();
  @Output() planLinkClicked = new EventEmitter<SavedSession>();
  @Output() linkClicked = new EventEmitter<SavedSession>();
  @Output() downloadClicked = new EventEmitter<SavedSession>();
  @Output() compareClicked = new EventEmitter<SavedSession>();
  @Output() deleteClicked = new EventEmitter<SavedSession>();

  /** Shared cursor between the timeline and the route map. */
  readonly hoverIdx = signal<number | null>(null);
  /** Range pinned on the timeline from an effort, lap or climb. */
  readonly highlight = signal<IndexRange | null>(null);
  /** Key of the effort / lap / climb currently pinned (marks it active in its list). */
  readonly activeKey = signal<string | null>(null);

  private readonly width = elementWidth(() => this.host);
  /**
   * Where the route map goes: beside the timeline and sections on wide layouts, under the
   * timeline otherwise; null until the page width is known, so the map is created only once.
   */
  readonly mapPlacement = computed<'side' | 'inline' | null>(() => {
    const w = this.width();
    if (w === 0) return null;
    return w >= SIDE_MAP_MIN_WIDTH ? 'side' : 'inline';
  });

  private readonly records = toSignal(this.store.records$, { initialValue: [] });
  private readonly sport = toSignal(this.store.sport$, { initialValue: 'CYCLING' });
  private readonly laps = toSignal(this.zones.laps$, { initialValue: [] });
  private readonly autoSegments = toSignal(this.zones.autoSegments$, { initialValue: [] });
  private readonly overview = toSignal(this.store.overview$, { initialValue: null });
  private readonly decoupling = toSignal(this.store.decoupling$, { initialValue: null });
  private readonly cadence = toSignal(this.store.cadence$, { initialValue: null });
  private readonly climbs = toSignal(this.store.climbs$, { initialValue: [] });

  readonly sections = computed(() =>
    analysisSections({
      records: this.records().length,
      laps: this.laps().length,
      autoSegments: this.autoSegments().length,
      power: this.sport() === 'CYCLING' && !!this.overview()?.hasPower,
      endurance: !!this.decoupling() || !!this.cadence(),
      climbs: this.climbs().length,
    }),
  );

  readonly phone = toSignal(inject(ResponsiveService).isMobile$, { initialValue: false });
  /** What the athlete folded or opened, on this device; null until they do. */
  private readonly chosenSections = signal(readOpenSections());
  readonly openSections = computed<ReadonlySet<AnalysisSectionId>>(
    () => this.chosenSections() ?? new Set(this.phone() ? OPEN_ON_PHONE : ALL_SECTIONS),
  );
  /** Something is selected on the timeline: on a phone it stays pinned only then. */
  readonly hasSelection = signal(false);

  readonly sectionId = sectionElementId;

  /** The session as stored, while an effort rating waits to be saved. */
  private unsavedRpe: SavedSession | null = null;
  private readonly rpeUpdate$ = new Subject<{ id: string; rpe: number }>();

  constructor() {
    this.rpeUpdate$
      .pipe(
        debounceTime(400),
        // One failed save must not end RPE autosave for the rest of the visit.
        switchMap(({ id, rpe }) =>
          this.history.updateSession(id, { rpe }).pipe(
            tap(() => (this.unsavedRpe = null)),
            catchError(() => {
              this.undoRpe();
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe();
    inject(DestroyRef).onDestroy(() => this.rpeUpdate$.complete());
  }

  /** A finding asks for the section that explains it. */
  openSection(id: AnalysisSectionId): void {
    if (!this.openSections().has(id)) this.toggleSection(id);
    afterNextRender(() => this.goTo(`#${sectionElementId(id)}`), { injector: this.injector });
  }

  toggleSection(id: AnalysisSectionId): void {
    const next = new Set(this.openSections());
    if (!next.delete(id)) next.add(id);
    this.chosenSections.set(next);
    saveOpenSections(next);
  }

  /**
   * An effort, lap or climb was picked: highlight its range on the timeline, whose pinned block
   * is in view at the top of the page.
   */
  pin(key: string, range: IndexRange): void {
    const picked = document.activeElement;
    this.activeKey.set(key);
    this.highlight.set({ ...range });
    this.hasSelection.set(true);
    // On a phone the timeline comes back to the top only now: keep what was picked clear of it.
    if (this.phone()) {
      afterNextRender(() => this.keepInView(picked), { injector: this.injector });
    }
  }

  onSelection(range: IndexRange | null): void {
    this.hasSelection.set(!!range);
    if (!range) this.activeKey.set(null);
  }

  private keepInView(picked: Element | null): void {
    const pinned = this.host.nativeElement.querySelector('.tl-pin');
    if (!picked || !pinned) return;
    if (picked.getBoundingClientRect().top < pinned.getBoundingClientRect().bottom) {
      picked.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  /** Shows a section, and leaves the keyboard on its title rather than on the link far above. */
  private goTo(selector: string): void {
    const section = this.host.nativeElement.querySelector(selector);
    section?.querySelector<HTMLElement>('.toggle')?.focus({ preventScroll: true });
    section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  selectRpe(session: SavedSession, rpe: number): void {
    const rpeBased = session.tss == null || session.tssFromRpe === true;
    const updated: SavedSession = { ...session, rpe };
    if (rpeBased) {
      updated.tss = Math.round(this.metrics.computeTssFromRpe(sessionMovingSeconds(session), rpe));
      updated.tssFromRpe = true;
      updated.tssSource = 'RPE';
    }
    if (this.unsavedRpe?.id !== session.id) this.unsavedRpe = session;
    this.store.sessionSubject.next(updated);
    this.rpeUpdate$.next({ id: session.id, rpe });
  }

  /** Not saved (the toast says why): the scale shows the stored value again. */
  private undoRpe(): void {
    const before = this.unsavedRpe;
    this.unsavedRpe = null;
    const current = this.store.sessionSubject.value;
    if (!before || current?.id !== before.id) return;
    const { rpe, tss, tssFromRpe, tssSource } = before;
    this.store.sessionSubject.next({ ...current, rpe, tss, tssFromRpe, tssSource });
  }

  /** Reflect a new alignment rating locally and in the history lists. */
  onAlignmentChanged(session: SavedSession, alignment: AlignmentScore): void {
    this.store.sessionSubject.next({ ...session, alignmentScore: alignment });
    this.history.applyAlignment(session.id, alignment);
  }

  onZoneSystemChange(id: string | null): void {
    this.zones.selectedSystemId$.next(id || null);
  }
}
