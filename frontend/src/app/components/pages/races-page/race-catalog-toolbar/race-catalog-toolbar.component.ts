import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { CountryFacet } from '../../../../services/race.service';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Search box, country picker and filters button above the race map (the map picks the sport). */
@Component({
  selector: 'app-race-catalog-toolbar',
  standalone: true,
  imports: [IconComponent, FormsModule, TranslatePipe],
  templateUrl: './race-catalog-toolbar.component.html',
  styleUrl: './race-catalog-toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceCatalogToolbarComponent {
  readonly countries = input.required<CountryFacet[]>();
  readonly country = input<string | null>(null);
  readonly query = input('');
  readonly filterCount = input(0);

  readonly countryChange = output<string>();
  readonly queryChange = output<string>();
  readonly openFilters = output<void>();
}
