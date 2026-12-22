import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  Signal,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { formatDate, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';
import { DistanceCategory, Race, RaceMapPin } from '../../../services/race.service';
import { RaceGoalService } from '../../../services/race-goal.service';
import { AuthService } from '../../../services/auth.service';
import { angularLocaleFor, uiLocale } from '../../../utils/locale.util';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import {
  activeFilterCount,
  applyRaceFilters,
  byDateThenTitle,
  dateLabelKey,
  DatePreset,
  DISTANCE_PRESETS_BY_SPORT,
  raceDate,
  VerifiedFilter,
} from './races-page.utils';
import { countryName } from './country-name';
import { RaceCatalogStore } from './race-catalog.store';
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

type RacesView = 'list' | 'map';

/** Below this width the list and the map are two views, and a race opens as a sheet. */
const COMPACT_QUERY = '(max-width: 1023px)';
/** Below this width the country goes into the filter sheet, so the list starts higher. */
const PHONE_QUERY = '(max-width: 768px)';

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
  private readonly translate = inject(TranslateService);
  readonly catalog = inject(RaceCatalogStore);

  private readonly breakpoints = inject(BreakpointObserver);
  readonly compact = this.narrowerThan(COMPACT_QUERY);
  readonly phone = this.narrowerThan(PHONE_QUERY);

  // ── Filters: the list and the map always show the same races ──
  readonly sport = signal<string | null>(null);
  readonly country = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly distanceFilters = signal<ReadonlySet<DistanceCategory>>(new Set());
  readonly datePreset = signal<DatePreset>('12m');
  readonly verifiedFilter = signal<VerifiedFilter>('all');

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

  readonly countries = computed(() => this.catalog.countriesFor(this.sport()));

  readonly distancePresets = computed(() => DISTANCE_PRESETS_BY_SPORT[this.sport() ?? ''] ?? []);

  /** Filters set in the sheet, which also holds the country on phones. */
  readonly filterCount = computed(
    () =>
      activeFilterCount({
        distances: this.distanceFilters(),
        datePreset: this.datePreset(),
        verified: this.verifiedFilter(),
      }) + (this.phone() && this.country() ? 1 : 0),
  );

  readonly isFiltered = computed(
    () => this.filterCount() > 0 || !!this.sport() || !!this.country() || !!this.searchQuery(),
  );

  /** The period the list covers, as text ("Next 12 months", "2027"). */
  readonly period = computed(() => {
    const preset = this.datePreset();
    const key = dateLabelKey(preset);
    return key ? (this.translate.instant(key) as string) : preset.slice(1);
  });

  private readonly criteria = computed(() => ({
    query: this.searchQuery(),
    keywords: (race: Race) => this.keywords(race),
    sport: this.sport(),
    country: this.country(),
    distances: this.distanceFilters(),
    verified: this.verifiedFilter(),
    datePreset: this.datePreset(),
  }));

  /** Chronological: the next race first, so the list reads like a season calendar. */
  readonly filteredRaces = computed<Race[]>(() =>
    applyRaceFilters(this.catalog.races(), this.criteria()).sort(byDateThenTitle),
  );

  /** The listed races that have a known location. */
  readonly mapPins = computed<RaceMapPin[]>(() =>
    this.filteredRaces().filter((r): r is Race & RaceMapPin => !!r.latitude && !!r.longitude),
  );

  readonly selectedRace = computed<Race | null>(() => {
    const id = this.selectedRaceId();
    return id ? this.catalog.find(id) : null;
  });

  constructor() {
    this.catalog.searchAsTyped(toObservable(this.searchQuery));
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

  selectSport(sport: string | null): void {
    this.sport.set(sport);
    this.distanceFilters.set(new Set());
    if (sport) this.catalog.loadCountries(sport);
    const country = this.country();
    if (country && !this.countries().includes(country)) this.country.set(null);
    this.completeList();
  }

  selectCountry(country: string | null): void {
    this.country.set(country);
    this.completeList();
  }

  /** Adds the races the map does not know (no location) to the browsed sport and country. */
  private completeList(): void {
    const sport = this.sport();
    const country = this.country();
    if (sport && country) this.catalog.browse(sport, country);
  }

  toggleDistance(category: DistanceCategory): void {
    this.distanceFilters.update((s) => {
      const next = new Set(s);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  }

  /** The words shown on a race's row, so typing them finds it ("semi belgique"). */
  private keywords(race: Race): string {
    const labels = [
      'RACES.SPORT_' + (race.sport || 'OTHER').toUpperCase(),
      ...(race.distanceCategory ? ['RACES.DISTANCE_' + race.distanceCategory] : []),
    ];
    return [...labels.map((k) => this.translate.instant(k)), countryName(race.country ?? '')].join(
      ' ',
    );
  }

  /** "Sunday 28 March 2027 · Brussels", under the name of the race open in the sheet. */
  whenAndWhere(race: Race): string {
    const date = raceDate(race.scheduledDate);
    const when = date
      ? formatDate(date, 'EEEE d MMMM y', angularLocaleFor(uiLocale().slice(0, 2)))
      : this.translate.instant('RACES.NO_DATE');
    return [when, race.location].filter(Boolean).join(' · ');
  }

  private narrowerThan(query: string): Signal<boolean> {
    return toSignal(this.breakpoints.observe(query).pipe(map((s) => s.matches)), {
      initialValue: false,
    });
  }

  resetSheetFilters(): void {
    if (this.phone()) this.country.set(null);
    this.distanceFilters.set(new Set());
    this.datePreset.set('12m');
    this.verifiedFilter.set('all');
  }

  resetAll(): void {
    this.resetSheetFilters();
    this.sport.set(null);
    this.country.set(null);
    this.searchQuery.set('');
  }

  /** Opens a race, from the list or from its pin. */
  selectRace(race: Pick<Race, 'id'>): void {
    this.catalog.fetch(race.id);
    this.selectedRaceId.set(race.id);
    if (this.compact()) this.sheetOpen.set(true);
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
