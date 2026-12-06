import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { CountryFacet, SportFacet } from '../../../../services/race.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { raceSportIcon } from '../races-page.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Search box, country picker, filters button and the sport pills above the race list. Sport pills
 * combine: "All sports" clears the pick, each sport pill adds or removes that sport.
 */
@Component({
  selector: 'app-race-catalog-toolbar',
  standalone: true,
  imports: [IconComponent, FormsModule, TranslatePipe, SportIconComponent],
  templateUrl: './race-catalog-toolbar.component.html',
  styleUrl: './race-catalog-toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceCatalogToolbarComponent {
  readonly sports = input.required<SportFacet[]>();
  /** Picked sports; empty = every sport. */
  readonly selectedSports = input<ReadonlySet<string>>(new Set());
  readonly countries = input.required<CountryFacet[]>();
  readonly country = input<string | null>(null);
  readonly query = input('');
  readonly filterCount = input(0);

  readonly toggleSport = output<string>();
  readonly allSports = output<void>();
  readonly countryChange = output<string>();
  readonly queryChange = output<string>();
  readonly openFilters = output<void>();

  readonly raceSportIcon = raceSportIcon;
  readonly totalCount = computed(() => this.sports().reduce((n, s) => n + s.raceCount, 0));

  isPicked(sport: string): boolean {
    return this.selectedSports().has(sport.toUpperCase());
  }
}
