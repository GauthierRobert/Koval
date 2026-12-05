import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { CountryFacet, SportFacet } from '../../../../services/race.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { raceSportIcon } from '../races-page.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Search box, country picker, filters button and the sport pills above the race list. */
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
  readonly sport = input<string | null>(null);
  readonly countries = input.required<CountryFacet[]>();
  readonly country = input<string | null>(null);
  readonly query = input('');
  readonly filterCount = input(0);

  readonly sportChange = output<string>();
  readonly countryChange = output<string>();
  readonly queryChange = output<string>();
  readonly openFilters = output<void>();

  readonly raceSportIcon = raceSportIcon;
}
