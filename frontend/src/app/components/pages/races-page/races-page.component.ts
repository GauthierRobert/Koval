import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  Signal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs/operators';
import { DistanceCategory, Race, RaceMapPin } from '../../../services/race.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { AuthService } from '../../../services/auth.service';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import {
  activeFilterCount,
  applyRaceFilters,
  byDateThenTitle,
  keepsSelection,
  pinsForMap,
  DatePreset,
  DISTANCE_PRESETS_BY_SPORT,
  VerifiedFilter,
} from './races-page.utils';
import { RaceCatalogStore } from './race-catalog.store';
import { RaceCatalogToolbarComponent } from './race-catalog-toolbar/race-catalog-toolbar.component';
import { RaceFiltersComponent } from './race-filters/race-filters.component';
import { RaceMapComponent } from './race-map/race-map.component';
import { RaceResultsComponent } from './race-results/race-results.component';
import { GpxEvent, RaceDetailComponent } from './race-detail/race-detail.component';
import { RaceEditModalComponent } from './race-edit-modal/race-edit-modal.component';
import {
  RaceCreated,
  RaceCreateModalComponent,
} from './race-create-modal/race-create-modal.component';

import { IconComponent } from '../../shared/icon/icon.component';

/** Below this width the detail panel no longer fits next to the list: it opens as a sheet. */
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
    RaceCatalogToolbarComponent,
    RaceFiltersComponent,
    RaceResultsComponent,
    RaceMapComponent,
    RaceDetailComponent,
    RaceEditModalComponent,
    RaceCreateModalComponent,
  ],
  providers: [RaceCatalogStore],
  templateUrl: './races-page.component.html',
  styleUrl: './races-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RacesPageComponent implements OnInit {
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly catalog = inject(RaceCatalogStore);

  readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe(COMPACT_QUERY)
      .pipe(map((s) => s.matches)),
    { initialValue: false },
  );

  // ── Filters ──
  readonly searchQuery = signal('');
  readonly distanceFilters = signal<ReadonlySet<DistanceCategory>>(new Set());
  readonly datePreset = signal<DatePreset>('12m');
  readonly verifiedFilter = signal<VerifiedFilter>('all');

  // ── UI state ──
  readonly selectedRaceId = signal<string | null>(null);
  readonly sheetOpen = signal(false);
  readonly filtersOpen = signal(false);
  /** Name to pre-fill in the create dialog; null while the dialog is closed. */
  readonly createPrefill = signal<string | null>(null);
  readonly editing = signal<{ race: Race; needsDetails: boolean } | null>(null);

  readonly goalRaceIds: Signal<ReadonlySet<string>> = toSignal(
    this.raceGoalService.goals$.pipe(
      map((goals) => new Set(goals.flatMap((g) => (g.raceId ? [g.raceId] : [])))),
    ),
    { initialValue: new Set<string>() },
  );

  readonly distancePresets = computed(
    () => DISTANCE_PRESETS_BY_SPORT[this.catalog.selectedSport() ?? ''] ?? [],
  );

  readonly filterCount = computed(() =>
    activeFilterCount({
      distances: this.distanceFilters(),
      datePreset: this.datePreset(),
      verified: this.verifiedFilter(),
    }),
  );

  private readonly criteria = computed(() => ({
    query: this.searchQuery().trim().toLowerCase(),
    distances: this.distanceFilters(),
    verified: this.verifiedFilter(),
    datePreset: this.datePreset(),
  }));

  /** Chronological: the next race first, so the list reads like a season calendar. */
  readonly filteredRaces = computed<Race[]>(() =>
    applyRaceFilters(this.catalog.races(), this.criteria()).sort(byDateThenTitle),
  );

  /** Every sport in every country, with the list's filters (no request per change). */
  readonly mapPins = computed<RaceMapPin[]>(() =>
    pinsForMap(this.catalog.mapPins(), this.catalog.selectedSport(), this.criteria()),
  );

  /** Sports the map's chips offer: the only sport picker of the page. */
  readonly mapSports = computed(() => this.catalog.sportFacets().map((f) => f.sport));

  readonly selectedRace = computed<Race | null>(() => {
    const id = this.selectedRaceId();
    return id ? this.catalog.find(id) : null;
  });

  constructor() {
    // Desktop keeps a race open in the side panel; phones wait for a tap.
    effect(() => {
      const list = this.filteredRaces();
      const current = this.selectedRaceId();
      const kept = current ? this.catalog.find(current) : null;
      if (!this.compact() && !keepsSelection(list, kept, this.catalog.selectedSport())) {
        this.selectedRaceId.set(list[0].id);
      }
    });
  }

  ngOnInit(): void {
    this.catalog.loadSportFacets();
    this.catalog.loadMapPins();
    // `/races?create=Name` (from the goal search) opens the create dialog pre-filled.
    const prefill = this.route.snapshot.queryParamMap.get('create');
    if (prefill) {
      this.createPrefill.set(prefill);
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  selectSport(sport: string): void {
    this.distanceFilters.set(new Set());
    this.catalog.selectSport(sport);
  }

  toggleDistance(category: DistanceCategory): void {
    this.distanceFilters.update((s) => {
      const next = new Set(s);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  }

  resetFilters(): void {
    this.distanceFilters.set(new Set());
    this.datePreset.set('12m');
    this.verifiedFilter.set('all');
  }

  /** A sport chip on the map: the list browses that sport, which the map highlights. */
  selectMapSport(sport: string): void {
    const facet = this.facetFor(sport);
    if (facet) this.selectSport(facet.sport);
  }

  /** A pin was clicked: open that race, and browse its sport and country so the list shows it. */
  selectPin(pin: RaceMapPin): void {
    const facet = this.facetFor(pin.sport);
    if (facet && facet.sport !== this.catalog.selectedSport()) {
      this.distanceFilters.set(new Set());
      this.catalog.selectSport(facet.sport, pin.country);
    } else if (pin.country && pin.country !== this.catalog.selectedCountry()) {
      this.catalog.selectCountry(pin.country);
    }
    this.catalog.fetch(pin.id);
    this.selectedRaceId.set(pin.id);
    if (this.compact()) this.sheetOpen.set(true);
  }

  private facetFor(sport?: string) {
    return this.catalog.sportFacets().find((f) => f.sport.toUpperCase() === sport?.toUpperCase());
  }

  selectRace(race: Race): void {
    this.selectedRaceId.set(race.id);
    if (this.compact()) this.sheetOpen.set(true);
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
    this.catalog.loadMapPins();
    this.catalog.store(race);
    this.selectRace(race);
    // A race the AI could not complete has no sport or date: open its form to finish it.
    if (needsDetails) this.editing.set({ race, needsDetails: true });
    this.catalog.loadSportFacets();
  }

  onSaved(race: Race): void {
    this.editing.set(null);
    this.catalog.loadMapPins();
    this.catalog.store(race);
    this.catalog.loadSportFacets();
  }

  /** AI completion saved new details while the edit form is still open. */
  onCompleted(race: Race): void {
    this.catalog.store(race);
    this.catalog.loadSportFacets();
  }

  onGpxSelected({ race, discipline, event }: GpxEvent): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file?.name.toLowerCase().endsWith('.gpx')) this.catalog.uploadGpx(race, discipline, file);
  }

  onLoopsChange({ race, discipline, event }: GpxEvent): void {
    this.catalog.setLoops(race, discipline, +(event.target as HTMLInputElement).value);
  }
}
