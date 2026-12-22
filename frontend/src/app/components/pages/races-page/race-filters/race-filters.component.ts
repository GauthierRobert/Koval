import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DistanceCategory } from '../../../../services/race.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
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
  imports: [TranslatePipe, ModalShellComponent, SegmentedComponent],
  templateUrl: './race-filters.component.html',
  styleUrl: './race-filters.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceFiltersComponent {
  readonly distancePresets = input<RacesDistancePreset[]>([]);
  readonly distances = input<ReadonlySet<DistanceCategory>>(new Set());
  readonly datePreset = input<DatePreset>('12m');
  readonly verified = input<VerifiedFilter>('all');
  /** Races matching the current filters, shown on the confirm button. */
  readonly resultCount = input(0);

  readonly toggleDistance = output<DistanceCategory>();
  readonly datePresetChange = output<DatePreset>();
  readonly verifiedChange = output<VerifiedFilter>();
  readonly resetAll = output<void>();
  readonly closed = output<void>();

  readonly dates = datePresets();
  readonly dateLabelKey = dateLabelKey;
  readonly verifiedOptions: SegmentedOption<VerifiedFilter>[] = [
    { value: 'all', label: 'RACES.FILTER_ALL' },
    { value: 'verified', label: 'RACES.FILTER_VERIFIED' },
    { value: 'community', label: 'RACES.FILTER_COMMUNITY' },
  ];
}
