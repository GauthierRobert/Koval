import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  Signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';
import { Race } from '../../../services/race.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { AuthService } from '../../../services/auth.service';
import { formatDayHeader } from '../../../utils/date.utils';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { raceDate } from './races-page.utils';
import { RaceCatalogStore } from './race-catalog.store';
import { RaceFiltersStore } from './race-filters.store';
import { RaceCatalogToolbarComponent } from './race-catalog-toolbar/race-catalog-toolbar.component';
import { RaceFiltersComponent } from './race-filters/race-filters.component';
import { RaceCountComponent } from './race-count/race-count.component';
import { RaceMapComponent } from './race-map/race-map.component';
import { RaceResultsComponent } from './race-results/race-results.component';
import { GpxEvent, RaceDetailComponent } from './race-detail/race-detail.component';
import { RaceEditModalComponent } from './race-edit-modal/race-edit-modal.component';
import {
  RaceCreated,
  RaceCreateModalComponent,
} from './race-create-modal/race-create-modal.component';

import { IconComponent } from '../../shared/icon/icon.component';
import { returnFocus } from '../../../utils/return-focus.util';

type RacesView = 'list' | 'map';

/** Below this width the list and the map are two views, and a race opens as a sheet. */
const COMPACT_QUERY = '(max-width: 1023px)';

@Component({
  selector: 'app-races-page',
  standalone: true,
  imports: [
    IconComponent,
    NgTemplateOutlet,
    TranslatePipe,
    ModalShellComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    SegmentedComponent,
    RaceCatalogToolbarComponent,
    RaceFiltersComponent,
    RaceCountComponent,
    RaceResultsComponent,
    RaceMapComponent,
    RaceDetailComponent,
    RaceEditModalComponent,
    RaceCreateModalComponent,
  ],
  providers: [RaceCatalogStore, RaceFiltersStore],
  templateUrl: './races-page.component.html',
  styleUrl: './races-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RacesPageComponent implements OnInit {
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService);
  readonly catalog = inject(RaceCatalogStore);
  readonly filters = inject(RaceFiltersStore);

  readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe(COMPACT_QUERY)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  // ── UI state ──
  readonly views: SegmentedOption<RacesView>[] = [
    { value: 'list', label: 'RACES.VIEW_LIST', icon: 'list' },
    { value: 'map', label: 'RACES.VIEW_MAP', icon: 'route' },
  ];
  readonly view = signal<RacesView>('list');
  readonly selectedRaceId = signal<string | null>(null);
  readonly sheetOpen = signal(false);
  readonly filtersOpen = signal(false);
  /** Name to pre-fill in the create dialog; null while the dialog is closed. */
  readonly createPrefill = signal<string | null>(null);
  readonly editing = signal<{ race: Race; needsDetails: boolean } | null>(null);

  /** Goal id by race id. */
  readonly goalByRace: Signal<ReadonlyMap<string, string>> = toSignal(
    this.raceGoalService.goals$.pipe(
      map((goals) => new Map(goals.flatMap((g) => (g.raceId ? [[g.raceId, g.id] as const] : [])))),
    ),
    { initialValue: new Map<string, string>() },
  );
  readonly goalRaceIds = computed<ReadonlySet<string>>(() => new Set(this.goalByRace().keys()));

  readonly selectedRace = computed<Race | null>(() => {
    const id = this.selectedRaceId();
    return id ? this.catalog.find(id) : null;
  });

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly injector = inject(Injector);
  private panelOpener: HTMLElement | null = null;

  constructor() {
    this.catalog.searchAsTyped(toObservable(this.filters.searchQuery));
  }

  ngOnInit(): void {
    this.catalog.load();
    // `/races?create=Name` (from the goal search) opens the create dialog pre-filled.
    const prefill = this.route.snapshot.queryParamMap.get('create');
    if (prefill) {
      this.createPrefill.set(prefill);
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  /** "Sunday, March 28, 2027 · Brussels", under the name of the race open in the sheet. */
  whenAndWhere(race: Race): string {
    const date = raceDate(race.scheduledDate);
    const when = date ? formatDayHeader(date, 'full') : this.translate.instant('RACES.NO_DATE');
    return [when, race.location].filter(Boolean).join(' · ');
  }

  /** Opens a race, from the list or from its pin. */
  selectRace(race: Pick<Race, 'id'>): void {
    this.catalog.fetch(race.id);
    this.selectedRaceId.set(race.id);
    if (this.compact()) this.sheetOpen.set(true);
    else this.followToPanel();
  }

  /**
   * The details open beside the list, behind every race of it for the Tab key: a keyboard user is
   * taken there, and back to the race on closing. A click leaves the focus where it is.
   */
  private followToPanel(): void {
    const opener = document.activeElement as HTMLElement | null;
    this.panelOpener = opener;
    if (!opener?.matches(':focus-visible')) return;
    afterNextRender(() => this.panel()?.nativeElement.focus(), { injector: this.injector });
  }

  closePanel(): void {
    this.selectedRaceId.set(null);
    returnFocus(this.panelOpener, document);
  }

  /** From the list, the race is done with; on the map it stays marked where it is. */
  closeSheet(): void {
    this.sheetOpen.set(false);
    if (this.view() === 'list') this.selectedRaceId.set(null);
  }

  isOwnRace(race: Race): boolean {
    return !!race.createdBy && race.createdBy === this.authService.currentUser?.id;
  }

  /** Opens the goal form with this race preselected, so the athlete picks its priority. */
  addToGoals(race: Race): void {
    this.router.navigate(['/goals'], { queryParams: { raceId: race.id } });
  }

  onCreated({ race, needsDetails }: RaceCreated): void {
    this.createPrefill.set(null);
    this.catalog.store(race);
    this.selectRace(race);
    // A race the AI could not complete has no sport or date: open its form to finish it.
    if (needsDetails) this.editing.set({ race, needsDetails: true });
    this.catalog.load();
  }

  onSaved(race: Race): void {
    this.editing.set(null);
    this.catalog.store(race);
    this.catalog.load();
  }

  /** AI completion saved new details while the edit form is still open. */
  onCompleted(race: Race): void {
    this.catalog.store(race);
  }

  onGpxSelected({ race, discipline, event }: GpxEvent): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.catalog.uploadGpx(race, discipline, file);
  }

  onLoopsChange({ race, discipline, event }: GpxEvent): void {
    this.catalog.setLoops(race, discipline, event.target as HTMLInputElement);
  }
}
