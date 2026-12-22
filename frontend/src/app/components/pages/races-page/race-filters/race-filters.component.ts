import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { DistanceCategory } from '../../../../services/race.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { countryName } from '../country-name';
import {
  DatePreset,
  dateLabelKey,
  datePresets,
  RacesDistancePreset,
  VerifiedFilter,
} from '../races-page.utils';

/** Secondary catalog filters (distance, date, verification) in a sheet on phones, a dialog on desktop. */
@Component({
  selector: 'app-race-filters',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ModalShellComponent, SegmentedComponent],
  templateUrl: './race-filters.component.html',
  styleUrl: './race-filters.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceFiltersComponent {
  readonly distancePresets = input<RacesDistancePreset[]>([]);
  readonly distances = input<ReadonlySet<DistanceCategory>>(new Set());
  readonly datePreset = input<DatePreset>('12m');
  readonly verified = input<VerifiedFilter>('all');
  /** Offered here when the toolbar has no room for them (phones); empty hides the field. */
  readonly countries = input<string[]>([]);
  readonly country = input<string | null>(null);
  /** Races matching the current filters, shown on the confirm button. */
  readonly resultCount = input(0);

  readonly countryChange = output<string | null>();
  readonly toggleDistance = output<DistanceCategory>();
  readonly datePresetChange = output<DatePreset>();
  readonly verifiedChange = output<VerifiedFilter>();
  readonly resetAll = output<void>();
  readonly closed = output<void>();

  readonly dates = datePresets();
  readonly dateLabelKey = dateLabelKey;
  readonly countryName = countryName;
  readonly verifiedOptions: SegmentedOption<VerifiedFilter>[] = [
    { value: 'all', label: 'RACES.FILTER_ALL' },
    { value: 'verified', label: 'RACES.FILTER_VERIFIED' },
    { value: 'community', label: 'RACES.FILTER_COMMUNITY' },
  ];
}
