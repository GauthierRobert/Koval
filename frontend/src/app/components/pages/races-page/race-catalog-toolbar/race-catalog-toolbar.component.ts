import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { RovingRadiosDirective } from '../../../shared/roving-radios/roving-radios.directive';
import { countryName } from '../country-name';
import { raceSportIcon } from '../races-page.utils';

/** Search, country, other filters and sport: everything that narrows the list and the map. */
@Component({
  selector: 'app-race-catalog-toolbar',
  standalone: true,
  imports: [IconComponent, FormsModule, TranslatePipe, SportIconComponent, RovingRadiosDirective],
  templateUrl: './race-catalog-toolbar.component.html',
  styleUrl: './race-catalog-toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceCatalogToolbarComponent {
  readonly sports = input<string[]>([]);
  /** Null: every sport. */
  readonly sport = input<string | null>(null);
  readonly countries = input<string[]>([]);
  /** Null: every country. */
  readonly country = input<string | null>(null);
  readonly query = input('');
  readonly filterCount = input(0);
  /** On phones the country is in the filter sheet. */
  readonly phone = input(false);

  readonly sportChange = output<string | null>();
  readonly countryChange = output<string | null>();
  readonly queryChange = output<string>();
  readonly openFilters = output<void>();

  readonly icon = raceSportIcon;
  readonly countryName = countryName;
}
